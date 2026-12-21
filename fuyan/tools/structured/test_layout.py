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

    def test_legacy(self):
        self.book = json.loads(Path(__file__).with_name('example.json').read_bytes())
        self.data = self.book['content']
        self.assertNotIn('<nav class="course-index"', self.build())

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
