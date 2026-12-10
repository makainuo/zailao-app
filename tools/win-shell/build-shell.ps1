# Build native Windows WebView2 shell: 再捞我一下.exe
param(
  [string]$OutDir = '',
  [string]$WebView2PkgDir = ''
)
$ErrorActionPreference = 'Stop'
$shellDir = $PSScriptRoot
$fuyanRoot = Split-Path -Parent (Split-Path -Parent $shellDir)
if (-not $OutDir) { $OutDir = $fuyanRoot }

$csc = Get-ChildItem "C:\Windows\Microsoft.NET\Framework64" -Filter "csc.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -Last 1 -ExpandProperty FullName
if (-not $csc) { throw "Cannot find .NET Framework csc.exe" }

$libDir = Join-Path $shellDir "lib"
New-Item -ItemType Directory -Force -Path $libDir | Out-Null

if ($WebView2PkgDir -and (Test-Path $WebView2PkgDir)) {
  Copy-Item -Force (Join-Path $WebView2PkgDir "lib\net462\Microsoft.Web.WebView2.Core.dll") $libDir
  Copy-Item -Force (Join-Path $WebView2PkgDir "lib\net462\Microsoft.Web.WebView2.WinForms.dll") $libDir
  Copy-Item -Force (Join-Path $WebView2PkgDir "runtimes\win-x64\native\WebView2Loader.dll") $libDir
}

$coreDll = Join-Path $libDir "Microsoft.Web.WebView2.Core.dll"
$wfDll = Join-Path $libDir "Microsoft.Web.WebView2.WinForms.dll"
$loaderDll = Join-Path $libDir "WebView2Loader.dll"
foreach ($f in @($coreDll, $wfDll, $loaderDll)) {
  if (-not (Test-Path $f)) { throw "Missing WebView2 runtime file: $f" }
}

$iconPath = Join-Path $fuyanRoot "assets\zai-lao-taskbar.ico"
$manifestPath = Join-Path $shellDir "app.manifest"
$srcPath = Join-Path $shellDir "ZaiLaoShell.cs"
$outExe = Join-Path $OutDir "再捞我一下.exe"

$argsList = @(
  "/nologo",
  "/target:winexe",
  "/platform:x64",
  "/optimize+",
  "/utf8output",
  "/win32icon:$iconPath",
  "/win32manifest:$manifestPath",
  "/reference:System.dll",
  "/reference:System.Core.dll",
  "/reference:System.Drawing.dll",
  "/reference:System.Windows.Forms.dll",
  "/reference:System.Web.Extensions.dll",
  "/reference:$coreDll",
  "/reference:$wfDll",
  "/out:$outExe",
  $srcPath
)

& $csc @argsList
if ($LASTEXITCODE -ne 0) { throw "csc.exe failed with exit code $LASTEXITCODE" }

Copy-Item -Force $coreDll $OutDir
Copy-Item -Force $wfDll $OutDir
Copy-Item -Force $loaderDll $OutDir

Write-Output "Built native shell: $outExe"
Get-Item $outExe, (Join-Path $OutDir "Microsoft.Web.WebView2.Core.dll"), (Join-Path $OutDir "Microsoft.Web.WebView2.WinForms.dll"), (Join-Path $OutDir "WebView2Loader.dll") | Select-Object Name, Length
