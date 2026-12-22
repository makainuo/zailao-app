"""Run with python fuyan/tools/structured/test_layout.py."""
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from build import compile_book


class LayoutTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.source = Path(tmp.name) / 'source.json'
        self.package = self.source.with_suffix('.zip')
        self.book = json.loads(Path(__file__).with_name('panes-example.json').read_bytes())
        self.data = self.book['content']
        self.table = self.data['blocks']['entry-tests']['c'][1]

    def build(self):
        self.source.write_text(json.dumps(self.book), encoding='utf8')
        compile_book(self.source, self.package)
        with zipfile.ZipFile(self.package) as archive:
            prefix = self.book['manifest']['id'] + '/'
            self.assertEqual(json.loads(archive.read(prefix+'content.json')), self.data)
            return archive.read(prefix+'content.html').decode()

    def test_order_and_escaping(self):
        self.data['panes'].reverse()
        self.table['columns'][1] = '"A" < B'
        self.table['rows'][0][2] = '0 < 5\nx & y'
        doc = self.build()
        self.assertLess(doc.index('<section id="section-quick"'), doc.index('<section id="section-disease"'))
        self.assertIn('data-label="&quot;A&quot; &lt; B"', doc)
        self.assertIn('0 &lt; 5\nx &amp; y', doc)
        self.assertEqual(doc.count('<th scope="row">'), 3)

    def test_answer_hierarchy(self):
        self.data['blocks']['entry-tests']['c'].extend([
            dict(k='key',runs=[['核心答案',False,''],['\n',False,''],['A & B',False,'']]),
            dict(k='fold',t='核对答案',c=[dict(k='p',runs=[['正确答案：A、B',True,''],['解释',False,'']])])])
        doc=self.build()
        self.assertIn('<strong class="answer-label">核心答案</strong><br>A &amp; B',doc)
        self.assertIn('<summary>核对答案</summary><p class="p"><strong>正确答案：A、B</strong>解释</p>',doc)
        self.assertNotIn('border-left:',doc)

    def test_legacy(self):
        self.book = json.loads(Path(__file__).with_name('example.json').read_bytes())
        self.data = self.book['content']
        self.assertNotIn('<nav class="course-index"', self.build())

    def test_desktop_navigation(self):
        gids=list(self.data['groups'])[::-1]
        self.book['desktop']={'sections':[{'title':'目录','ids':gids}]}
        doc=self.build()
        self.assertEqual(doc.count('class="study-entry"'),len(self.data['blocks']))
        self.assertNotIn('<article id=',doc)
        self.assertIn('href="#'+gids[0]+'" aria-label="01 ',doc)
        self.assertEqual(doc.count('class="back-index"'),len(self.data['blocks']))
        gids.pop()
        with self.assertRaises(ValueError):
            self.build()

    def test_display_labels_travel_with_manifest(self):
        self.book['desktop']={'labels':{'entry-tests':'示例'}}
        self.assertIn('>示例</b>',self.build())
        with zipfile.ZipFile(self.package) as archive:
            manifest=json.loads(archive.read('panes-demo/manifest.json'))
            self.assertEqual(manifest['desktop'],self.book['desktop'])

    def test_rejected_before_overwrite(self):
        self.build()
        original=self.package.read_bytes()
        nodes=self.data['blocks']['entry-tests']['c']
        deep=dict(k='p',t='正文')
        for _ in range(25):
            deep=dict(k='fold',t='折叠',c=[deep])
        for invalid in (deep,dict(k='jump',id='absent'),dict(k='image',file='../outside.png'),
                        dict(k='unknown'),dict(k='fold',t='重复',id='entry-tests',c=[])):
            nodes.append(invalid)
            with self.assertRaises(ValueError):
                self.build()
            nodes.pop()
            self.assertEqual(original,self.package.read_bytes())

    def test_duplicate_master_key(self):
        for block in self.data['blocks'].values():
            block['masterKey']='shared-test'
        with self.assertRaises(ValueError):
            self.build()

    def test_bad_exercises(self):
        self.book=json.loads(Path(__file__).with_name('example.json').read_bytes())
        self.data=self.book['content']
        for invalid in ([True],[-1],[9999],[0,0]):
            self.book['questions'][0]['answer']=invalid
            with self.assertRaises(ValueError):
                self.build()

    def test_invalid_panes(self):
        panes = self.data['panes']
        for invalid in ([], panes[:-1], panes+[panes[0]], panes+[dict(id='unused',title='空')]):
            with self.subTest(panes=invalid), self.assertRaises(ValueError):
                self.data['panes'] = invalid
                self.build()

    def test_invalid_tables(self):
        for bad in [dict(columns=['同名','同名']), dict(rows=[]), dict(rows=[['短行']]),
                    dict(rows=[['', 'a', 'b', 'c', 'd']]), dict(rows=[['x',2,'b','c','d']])]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.data['blocks']['entry-tests']['c'][1] = {**self.table, **bad}
                self.build()


if __name__ == '__main__':
    unittest.main()
