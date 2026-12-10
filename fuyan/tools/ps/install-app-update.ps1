param([Parameter(Mandatory = $true)][string]$PlanPath)

$ErrorActionPreference = 'Stop'
$plan = Get-Content -LiteralPath $PlanPath -Raw -Encoding UTF8 | ConvertFrom-Json
$root = [IO.Path]::GetFullPath($plan.root)
$work = [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($PlanPath))
$next = Join-Path $work 'next'
$backup = Join-Path $work 'previous'
$failed = Join-Path $work 'failed'
$nativeExe = Join-Path $root '再捞我一下.exe'
$env:FUYAN_DATA = $plan.data
$encoding = [Text.UTF8Encoding]::new($false)

function Write-Result($Phase, $Version, $Message) {
  $json = @{ phase = $Phase; version = $Version; error = $Message } | ConvertTo-Json -Compress
  [IO.File]::WriteAllText($plan.result, $json, $encoding)
}

function Get-NativeWindow {
  $name = [IO.Path]::GetFileNameWithoutExtension($nativeExe)
  $session = (Get-Process -Id $PID).SessionId
  Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object {
    try { $_.SessionId -eq $session -and $_.MainModule.FileName -eq $nativeExe } catch { $false }
  }
}

function Close-NativeWindow($Process) {
  if ($Process.HasExited) { return }
  # Let WinForms dispose WebView2 and release the installation before renaming it.
  $null = $Process.CloseMainWindow()
  if (-not $Process.WaitForExit(12000)) { throw 'The desktop window did not close.' }
}

function Stop-FailedApp($Process, [bool]$Native) {
  if (-not $Process) { return }
  $children = @()
  if ($Native) {
    $node = Join-Path $root 'runtime\node\node.exe'
    $children = @(Get-CimInstance Win32_Process -Filter ("ParentProcessId = {0}" -f $Process.Id) |
      Where-Object { $_.ExecutablePath -eq $node } |
      ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue })
  }
  if (-not $Process.HasExited) {
    if ($Native) {
      $null = $Process.CloseMainWindow()
      $null = $Process.WaitForExit(3000)
    }
    if (-not $Process.HasExited) { $Process.Kill() }
    if (-not $Process.WaitForExit(5000)) { throw 'The failed program could not be stopped.' }
  }
  foreach ($child in $children) {
    if (-not $child.HasExited) {
      $child.Kill()
      if (-not $child.WaitForExit(5000)) { throw 'The failed backend could not be stopped.' }
    }
  }
}

function Start-App([bool]$Native) {
  if ($Native) {
    return Start-Process -FilePath $nativeExe -ArgumentList '--port', ([string]$plan.port) `
      -WorkingDirectory $plan.data -WindowStyle Normal -PassThru
  }
  $node = Join-Path $root 'runtime\node\node.exe'
  Start-Process -FilePath $node -ArgumentList 'server.js', '--no-open', '--port', ([string]$plan.port) `
    -WorkingDirectory $root -WindowStyle Hidden -PassThru
}

function Wait-ForApp($Process, $Version, [bool]$Native) {
  $until = [DateTime]::UtcNow.AddSeconds(15)
  while ([DateTime]::UtcNow -lt $until) {
    $Process.Refresh()
    if ($Process.HasExited) { break }
    try {
      $request = [Net.WebRequest]::Create("http://127.0.0.1:$($plan.port)/api/health")
      $request.Timeout = 750
      $request.Proxy = $null
      $reply = $request.GetResponse()
      try {
        $reader = [IO.StreamReader]::new($reply.GetResponseStream())
        try { $info = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
      } finally { $reply.Dispose() }
      $started = if ($Native) { $Process.MainWindowHandle -ne [IntPtr]::Zero } else { $info.pid -eq $Process.Id }
      if ($started -and $info.app -eq 'fuyan' -and $info.version -eq $Version `
          -and [IO.Path]::GetFullPath($info.root) -eq $root `
          -and [IO.Path]::GetFullPath($info.dataDir) -eq [IO.Path]::GetFullPath($plan.data)) { return }
    } catch {}
    Start-Sleep -Milliseconds 180
  }
  throw "Version $Version did not start on port $($plan.port)."
}

$oldMoved = $false
$newMoved = $false
$app = $null
$nativeWindows = @()
$reopenNative = $false
try {
  if ([IO.Path]::GetDirectoryName($work) -ne [IO.Path]::GetDirectoryName($root) `
      -or [IO.Path]::GetFileName($work) -notlike '.zailao-update-*' `
      -or -not (Test-Path -LiteralPath (Join-Path $next 'version.json'))) {
    throw 'Invalid update staging directory.'
  }
  $nativeWindows = @(Get-NativeWindow)
  $reopenNative = $nativeWindows.Count -gt 0
  if ($reopenNative) {
    foreach ($file in @([IO.Path]::GetFileName($nativeExe), 'Microsoft.Web.WebView2.Core.dll',
        'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')) {
      if (-not (Test-Path -LiteralPath (Join-Path $next $file) -PathType Leaf)) {
        throw "The update package is missing a desktop file: $file"
      }
    }
  }
  $old = Get-Process -Id $plan.pid -ErrorAction SilentlyContinue
  [IO.File]::WriteAllText((Join-Path $work 'waiting'), '', $encoding)
  if ($old -and -not $old.WaitForExit(20000)) { throw 'The existing program did not exit.' }
  foreach ($window in $nativeWindows) { Close-NativeWindow $window }
  [IO.Directory]::Move($root, $backup)
  $oldMoved = $true
  [IO.Directory]::Move($next, $root)
  $newMoved = $true
  $app = Start-App $reopenNative
  Wait-ForApp $app $plan.version $reopenNative
  Write-Result 'installed' $plan.version ''
} catch {
  $problem = $_.Exception.Message
  if ($oldMoved) {
    try {
      Stop-FailedApp $app $reopenNative
      if ($newMoved) { [IO.Directory]::Move($root, $failed) }
      [IO.Directory]::Move($backup, $root)
      $oldApp = Start-App $reopenNative
      Wait-ForApp $oldApp $plan.oldVersion $reopenNative
      Write-Result 'rolled-back' $plan.version $problem
    } catch {
      Write-Result 'error' $plan.version ($problem + ' ' + $_.Exception.Message + ' Backup: ' + $backup)
    }
  } else {
    if ($old -and $old.HasExited) {
      try {
        $reopen = $reopenNative -and -not @(Get-NativeWindow).Count
        $oldApp = Start-App $reopen
        Wait-ForApp $oldApp $plan.oldVersion $reopen
      } catch { $problem += ' ' + $_.Exception.Message }
    }
    Write-Result 'error' $plan.version $problem
  }
}
