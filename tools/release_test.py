"""Offline release checks. Git uses a disposable repo, HTTP and deployment are mocked."""
import contextlib
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import release as r


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        stack=self.enter_stack=contextlib.ExitStack()
        self.addCleanup(stack.close)
        root=Path(stack.enter_context(tempfile.TemporaryDirectory()))
        stack.enter_context(patch.object(r,'ROOT',root))
        stack.enter_context(patch.dict(os.environ,{'GIT_CONFIG_GLOBAL':os.devnull,'GIT_CONFIG_NOSYSTEM':'1'}))
        stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.deploys=[]
        self.pushes=[]
        self.tests=0
        actual=r.run

        def local(*args,**kw):
            if args[0]=='git':
                if args[1]=='remote':
                    return 'https://github.com/'+r.REPO+'.git'
                if args[1]=='fetch':
                    return ''
                if args[1]=='push':
                    self.pushes.append(args[-1])
                    args=('git','update-ref','refs/remotes/origin/main','HEAD')
                return actual(*args,cwd=root,**kw)
            if args[0]==r.NODE:
                if args[1]=='--version':
                    return 'v24'
                self.tests+=1
                self.assertEqual((kw['cwd']/'other.js').read_text(),'original')
                return '# pass 1'
            if args[:3]==(r.RENDER,'deploys','create'):
                self.deploys.append(args[5])
                return '{}'
            raise AssertionError('Unexpected external command')

        stack.enter_context(patch.object(r,'run',local))
        self.pages=stack.enter_context(patch.object(r,'verify_pages',return_value=True))
        stack.enter_context(patch.object(r,'checks',return_value={'chrome':'success','deploy':'success'}))
        stack.enter_context(patch.object(r,'verify_server',return_value=True))
        stack.enter_context(patch.object(r,'render_status',side_effect=lambda sha:'live' if sha in self.deploys else None))
        r.git('init','-q','-b','main')
        r.git('config','user.name','Local test')
        r.git('config','user.email','test@example.invalid')
        (root/'tests').mkdir()
        (root/'tests/example.test.cjs').touch()
        (root/'other.js').write_text('original')
        r.git('add','.')
        r.git('commit','-qm','initial')
        r.git('update-ref','refs/remotes/origin/main','HEAD')
        (root/'other.js').write_text('unrelated')
        (root/'admin.html').write_text('test')

    def test_preview_check_publish(self):
        r.main(['admin.html'])
        self.assertEqual(self.tests,0)
        r.main(['--check','admin.html'])
        self.assertFalse(self.pushes)
        r.main(['--publish','-m','UI','admin.html'])
        self.assertEqual(self.tests,1)
        self.assertEqual(len(self.pushes),1)
        self.assertEqual(r.git('diff','--name-only'),'other.js')
        self.assertFalse(self.deploys)
        self.pages.assert_called_once()

    def test_resume_without_new_deploy(self):
        (r.ROOT/'server').mkdir()
        (r.ROOT/'server/test.mjs').touch()
        with patch.object(r,'monitor',side_effect=r.Failure('timeout')):
            with self.assertRaises(r.Failure):
                r.main(['--publish','-m','server','server/test.mjs'])
        r.main(['--resume'])
        self.assertEqual(self.deploys,[r.git('rev-parse','HEAD')])
        self.assertEqual(len(self.pushes),1)
        self.pages.assert_not_called()

    def test_block_staged_and_unsupported(self):
        (r.ROOT/'firestore.rules').touch()
        with self.assertRaises(r.Failure):
            r.main(['--publish','-m','unsupported','firestore.rules'])
        r.git('add','other.js')
        with self.assertRaises(r.Failure):
            r.main(['--publish','-m','staged','admin.html'])
        self.assertEqual(r.git('diff','--cached','--name-only'),'other.js')
        self.assertFalse(self.pushes)


if __name__=='__main__':
    unittest.main()
