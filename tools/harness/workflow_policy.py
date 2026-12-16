"""검토된 GitHub Actions workflow만 허용하는 정책 검사기.

2026-12-15 사용자 명시 지시로 main 배포 workflow를 도입했다. 표준 라이브러리만
사용하므로 YAML 전체를 해석하지 않고, 검토가 필요한 위험 패턴을 줄 단위로 거부한다.
"""
import re

ALLOWED_FILES = {'deploy.yml'}
ALLOWED_TRIGGERS = {'push', 'workflow_dispatch'}
FORBIDDEN_WORDS = ['pull_request_target', 'workflow_run', 'write-all', 'self-hosted']
PINNED_ACTION = re.compile(r'[\w.-]+/[\w.-]+(?:/[\w./-]+)?@[0-9a-f]{40}\s+#\s*v\d[\w.]*')


def _indent(line):
    return len(line) - len(line.lstrip(' '))


def _block(lines, key):
    """최상위 key 아래에 들여쓴 줄을 돌려준다. 한 줄 값이면 그 값을 한 줄로 돌려준다."""
    for index, line in enumerate(lines):
        match = re.fullmatch(r"['\"]?" + re.escape(key) + r"['\"]?:(.*)", line.rstrip())
        if not match:
            continue
        inline = match[1].split('#')[0].strip()
        if inline:
            return [inline]
        body = []
        for following in lines[index + 1:]:
            if following.strip() and _indent(following) == 0:
                break
            body.append(following)
        return body
    return None


def _children(body):
    filled = [line for line in body if line.strip() and not line.lstrip().startswith('#')]
    if not filled:
        return {}
    base = min(_indent(line) for line in filled)
    result = {}
    current = None
    for line in filled:
        if _indent(line) == base:
            current = line.strip().split(':')[0].strip('\'"')
            result[current] = [line.strip().partition(':')[2]]
        elif current:
            result[current].append(line)
    return result


def _push_branches(push):
    if 'branches:' not in push:
        return []
    value = push.split('branches:', 1)[1]
    inline = re.match(r'\s*\[([^\]]*)\]', value)
    if inline:
        return [item.strip().strip('\'"') for item in inline[1].split(',') if item.strip()]
    found = []
    for line in value.splitlines()[1:]:
        item = re.fullmatch(r'\s*-\s*[\'"]?([^\s\'"#]+)[\'"]?\s*(?:#.*)?', line)
        if not item:
            break
        found.append(item[1])
    return found


def check(name, text):
    """정책 위반 설명 목록을 돌려준다. 빈 목록이면 통과다."""
    errors = []
    if name not in ALLOWED_FILES:
        return ['검토 목록에 없는 workflow 파일: ' + name]
    if '\t' in text:
        errors.append('탭 들여쓰기는 허용하지 않습니다.')
    lines = text.splitlines()
    code = [line.split(' #')[0] if not line.lstrip().startswith('#') else '' for line in lines]
    for word in FORBIDDEN_WORDS:
        if any(word in line for line in code):
            errors.append('금지된 설정: ' + word)

    triggers = _block(lines, 'on')
    if triggers is None or len(triggers) == 1 and _indent(triggers[0]) == 0:
        errors.append('on은 push(main)와 workflow_dispatch를 블록으로 명시해야 합니다.')
    else:
        events = _children(triggers)
        extra = sorted(set(events) - ALLOWED_TRIGGERS)
        if extra:
            errors.append('허용되지 않은 트리거: ' + ', '.join(extra))
        if 'push' not in events:
            errors.append('push 트리거가 필요합니다.')
        else:
            push = '\n'.join(events['push'])
            if _push_branches(push) != ['main'] or re.search(r'\b(tags|branches-ignore|tags-ignore)\s*:', push):
                errors.append('push 트리거는 main 브랜치만 허용합니다.')

    permissions = _block(lines, 'permissions')
    if permissions is None:
        errors.append('최상위 permissions를 명시해야 합니다.')
    elif len(permissions) == 1 and _indent(permissions[0]) == 0 and permissions[0] not in {'{}', 'read-all'}:
        errors.append('최상위 permissions는 항목별 최소 권한으로 명시해야 합니다.')
    if _block(lines, 'concurrency') is None:
        errors.append('동시 배포를 막는 concurrency가 필요합니다.')

    run_indent = None
    for number, line in enumerate(lines, 1):
        stripped = line.strip()
        if run_indent is not None:
            if stripped and _indent(line) <= run_indent:
                run_indent = None
            elif '${{' in line:
                errors.append('%d행: 스크립트 안에 표현식을 직접 넣지 말고 env로 전달하세요.' % number)
                continue
        match = re.match(r'\s*(?:-\s+)?uses:\s*(.+)$', line)
        if match and not PINNED_ACTION.fullmatch(match[1].strip()):
            errors.append('%d행: 액션은 40자리 커밋 SHA와 버전 주석으로 고정해야 합니다.' % number)
        match = re.match(r'(\s*(?:-\s+)?)run:\s*(.*)$', line)
        if match:
            if '${{' in match[2]:
                errors.append('%d행: 스크립트 안에 표현식을 직접 넣지 말고 env로 전달하세요.' % number)
            if match[2].strip() in {'|', '>', '|-', '>-', '|+', '>+'}:
                run_indent = len(match[1])
        if re.search(r'\$\{\{[^}]*\bsecrets\.', line) and not re.fullmatch(r'[A-Z][A-Z0-9_]*:\s*\$\{\{\s*secrets\.[A-Z][A-Z0-9_]*\s*\}\}', stripped):
            errors.append('%d행: secret은 env 항목 하나에 그대로 전달해야 합니다.' % number)
    return errors


def require(name, text):
    errors = check(name, text)
    if errors:
        raise ValueError('workflow 정책 위반(' + name + '): ' + '; '.join(errors))
