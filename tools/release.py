#!/usr/bin/env python3
"""HiV release helper. Default action is an offline preview."""
import argparse
import concurrent.futures
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
REPO = 'dobrenkiys22/hiv_miniapp'
PAGES = 'https://dobrenkiys22.github.io/hiv_miniapp/'
API = 'https://hiv-miniapp-api.onrender.com/'
SERVICE = 'srv-dcht688u01pc73c7hhhg'
RENDER = shutil.which('render') or str(Path.home()/'.local/bin/render')
NODE = shutil.which('node') or str(Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node')


class Failure(Exception):
    pass


def run(*args, cwd=ROOT, env=None, timeout=60, raw=False):
    try:
        proc = subprocess.run(args, cwd=cwd, env=env, timeout=timeout, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise Failure(f'{Path(args[0]).name} — {type(exc).__name__}') from None
    if proc.returncode:
        # Never echo credential helpers, raw HTTP bodies, or test data.
        if args[0] == NODE:
            names = re.findall(r'^[✖×] (.{1,95})', proc.stdout.decode(errors='replace'), re.M)
            raise Failure('Тесты не прошли. '+ ' / '.join(dict.fromkeys(names[:3])))
        raise Failure(f'{Path(args[0]).name} {args[1].split()[0]} — код {proc.returncode}')
    return proc.stdout if raw else proc.stdout.decode().strip()


def git(*args, **kw):
    return run('git', *args, **kw)


def require(ok, message):
    if not ok:
        raise Failure(message)


def targets(files):
    pages, server = [], False
    for f in files:
        if f in ('admin.html', 'index.html', 'owner.html') or f.startswith('src/'):
            pages.append(f)
        elif f.startswith('server/') and f.endswith('.mjs') and not f.endswith('.test.mjs'):
            server = True
        elif not (f.startswith(('tests/', 'tools/')) or f.endswith(('.md', '.test.mjs'))
                  or f in ('package.json', 'package-lock.json', '.gitignore')):
            raise Failure('Для этого файла нужен отдельный процесс выпуска — '+f)
    return pages, server


def snapshot(files, folder):
    # A temporary index includes new and deleted paths, never unrelated local edits.
    env = dict(os.environ, GIT_INDEX_FILE=str(folder/'index'))
    git('read-tree', 'HEAD', env=env)
    git('--literal-pathspecs', 'add', '-A', '--', *files, env=env)
    git('diff', '--cached', '--check', env=env)
    changes = git('diff', '--cached', '--name-only', '--no-renames', '-z', env=env, raw=True)
    changed = changes.decode().strip('\0').split('\0') if changes else []
    require(changed, 'Нет изменений для выпуска')
    require(set(changed) <= set(files), 'Укажи отдельные файлы, без папок')
    tree = git('write-tree', env=env)
    return tree, changed, env


def test_tree(tree, folder, env, cache):
    version = run(NODE, '--version')
    modules = ROOT/'node_modules'
    fingerprint = [tree, version, modules.stat().st_mtime_ns if modules.exists() else None]
    if cache.exists():
        record = json.loads(cache.read_text())
        if record['key'] == fingerprint and 0 <= time.time()-record['at'] < 3600:
            print('Тесты уже пройдены на этой версии —', record['count'])
            return
    work = folder/'work'
    work.mkdir()
    git('checkout-index', '--all', '--prefix='+str(work)+'/', env=env)
    if modules.exists():
        (work/'node_modules').symlink_to(modules, target_is_directory=True)
    tests = sorted(work.glob('tests/*.test.cjs')) + sorted(work.glob('server/*.test.mjs'))
    require(tests, 'Тесты не найдены')
    report = run(NODE, '--experimental-vm-modules', '--test', '--test-reporter=tap',
                 *[str(t.relative_to(work)) for t in tests], cwd=work, timeout=360)
    passed = re.search(r'^# pass (\d+)$', report, re.M)
    require(passed and int(passed[1]) > 0 and not re.search(r'^# (fail|cancelled) [1-9]',report,re.M),
            'Не подтверждено прохождение тестов')
    cache.write_text(json.dumps(dict(key=fingerprint, at=time.time(), count=int(passed[1]))))
    print('Тесты пройдены —', passed[1])


def fetch(url, headers=False):
    return run('curl', '-fsS', '--max-time', '18', *(['-i'] if headers else []), url, raw=True, timeout=22)


def checks(sha):
    url = f'https://api.github.com/repos/{REPO}/commits/{sha}/check-runs?ts={time.time_ns()}'
    runs = json.loads(fetch(url))['check_runs']
    return {r['name']: r['conclusion'] or 'waiting' for r in runs if r['head_sha']==sha}


def render_status(sha):
    rows = json.loads(run(RENDER,'deploys','list',SERVICE,'-o','json',timeout=25))
    for row in rows:
        d = row.get('deploy',row)
        if d.get('commit',{}).get('id') == sha:
            return d['status']
    return None


def verify_pages(sha, files):
    def matches(f):
        url = PAGES+quote(f)+'?v='+sha[:12]+'-'+str(time.time_ns())
        if not git('ls-tree',sha,'--',f):
            return run('curl','-sS','--max-time','18','-o',os.devnull,'-w','%{http_code}',url)=='404'
        return fetch(url)==git('show',sha+':'+f,raw=True)
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        return all(pool.map(matches,files))


def verify_server(sha):
    return (b'x-release: '+sha[:12].encode()) in fetch(API+'health',True).lower() and json.loads(fetch(API+'ready')).get('ok') is True


def monitor(sha, pages, server, timeout):
    deadline = time.monotonic()+timeout
    pending = {'chrome'}
    if pages:
        pending.add('Pages')
    if server:
        pending.add('Render')
    while pending and time.monotonic()<deadline:
        if 'Render' in pending:
            try:
                status = render_status(sha)
                if status=='live' and verify_server(sha):
                    pending.remove('Render')
                    print('Render — версия и готовность подтверждены')
            except (Failure,ValueError,KeyError):
                status = None
            if status in ('build_failed','update_failed','canceled','deactivated','pre_deploy_failed'):
                raise Failure('Render — '+status)
        if pending & {'chrome','Pages'}:
            try:
                ci = checks(sha)
            except (Failure,ValueError,KeyError):
                ci = {}
            for name in ['chrome']+(['build','deploy'] if pages else []):
                if ci.get(name) not in (None,'waiting','success'):
                    raise Failure('GitHub '+name+' — '+ci[name])
            if ci.get('chrome')=='success' and 'chrome' in pending:
                pending.remove('chrome')
                print('Chrome — проверки пройдены')
            if 'Pages' in pending and ci.get('deploy')=='success':
                try:
                    if verify_pages(sha,pages):
                        pending.remove('Pages')
                        print('Сайт — проверено файлов:',len(pages))
                except Failure:
                    pass
        if pending:
            time.sleep(min(15,max(0,deadline-time.monotonic())))
    require(not pending,'Не подтверждено за отведённое время — '+', '.join(sorted(pending)))


def main(argv=None):
    parser=argparse.ArgumentParser(description='Без флагов — только локальный план выпуска')
    modes=parser.add_mutually_exclusive_group()
    modes.add_argument('--check',action='store_true',help='проверить будущий коммит без отправки')
    modes.add_argument('--publish',action='store_true',help='проверить, создать коммит и опубликовать')
    modes.add_argument('--resume',action='store_true',help='продолжить последний начатый выпуск')
    parser.add_argument('-m','--message')
    parser.add_argument('files',nargs='*')
    args=parser.parse_args(argv)
    require(git('branch','--show-current')=='main','Ожидалась ветка main')
    head=git('rev-parse','HEAD')
    meta=Path(git('rev-parse','--absolute-git-dir'))
    journal=meta/'hiv-release.json'
    if args.resume:
        require(not args.files and not args.message and journal.exists(),'Нет выпуска для продолжения или переданы лишние параметры')
        state=json.loads(journal.read_text())
        require(state['sha']==head,'HEAD изменился после выпуска')
        files=state['files']
    else:
        require(args.files,'Укажи файлы относительно корня проекта')
        require(all(p==str(Path(p)) and not Path(p).is_absolute() and '..' not in Path(p).parts
                    and not (ROOT/p).is_dir() for p in args.files),'Нужны относительные пути к файлам')
        require(not git('diff','--cached','--name-only'),'В индексе уже есть изменения. Проверь их перед выпуском')
        if args.publish:
            require(args.message and args.message.strip(),'Укажи описание коммита через -m')
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)
            tree,files,env=snapshot(args.files,folder)
            pages,server=targets(files)
            print('Файлов:',len(files),'· Сайт:',len(pages),'· Render:', 'да' if server else 'нет')
            if not (args.check or args.publish):
                print('Только план. Ничего не опубликовано.')
                return
            test_tree(tree,folder,env,meta/'hiv-tested.json')
            if args.check:
                return
    require(git('remote','get-url','--push','origin') in ('https://github.com/'+REPO+'.git','git@github.com:'+REPO+'.git'),
            'Неожиданный адрес origin')
    git('fetch','-q','origin','main')
    remote=git('rev-parse','origin/main')
    if not args.resume:
        require(head==remote==git('rev-parse','HEAD'),'Ветка изменилась. Сверь Git')
        require(not git('diff','--cached','--name-only'),'Индекс изменился во время проверки')
        git('--literal-pathspecs','add','-A','--',*files)
        require(git('write-tree')==tree,'Файлы изменились во время проверки. Проверь индекс')
        git('commit','-qm',args.message)
        require(git('rev-parse','HEAD^{tree}')==tree,'Состав коммита изменился')
        state=dict(sha=git('rev-parse','HEAD'),parent=head,files=files)
        journal.write_text(json.dumps(state))
    sha=state['sha']
    require(remote in (sha,state['parent']),'На GitHub уже другая версия')
    if remote!=sha:
        git('push','-q','origin',sha+':refs/heads/main')
    print('GitHub —',sha[:8])
    pages,server=targets(files)
    if server and not render_status(sha):
        run(RENDER,'deploys','create',SERVICE,'--commit',sha,'--confirm','-o','json')
    monitor(sha,pages,server,480)
    journal.unlink()
    print('Выпуск подтверждён')


if __name__=='__main__':
    try:
        main()
    except (Failure,OSError,ValueError,KeyError) as error:
        sys.exit('Остановлено. '+(str(error) if isinstance(error,Failure) else type(error).__name__))
