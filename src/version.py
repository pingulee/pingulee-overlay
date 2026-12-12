"""버전 정보와 GitHub 최신 릴리스 확인."""

LOCAL_VERSION = '1.0.6-local'
REPOSITORY = 'pingulee/pingulee-overlay'
RELEASES_URL = 'https://github.com/' + REPOSITORY + '/releases/latest'


def _numbers(text):
    import re
    return tuple(int(x) for x in re.findall(r'\d+', str(text).split('-')[0])[:3])


def check_update(timeout=5):
    """GitHub 최신 릴리스와 지금 버전을 비교한다. 실패하면 error에 이유를 담는다."""
    current = LOCAL_VERSION.split('-')[0]
    result = {'has_update': False, 'current': current, 'latest': None, 'url': RELEASES_URL, 'error': None}
    try:
        import json
        import urllib.request
        from network_policy import github_connection
        request = urllib.request.Request('https://api.github.com/repos/' + REPOSITORY + '/releases/latest',
                                         headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'pinglee'})
        with github_connection(), urllib.request.urlopen(request, timeout=timeout) as response:
            data = json.loads(response.read().decode('utf-8'))
        latest = str(data.get('tag_name') or '').lstrip('v')
        result['latest'] = latest or None
        result['url'] = data.get('html_url') or RELEASES_URL
        result['has_update'] = bool(latest) and _numbers(latest) > _numbers(current)
    except Exception as error:
        result['error'] = str(error) or type(error).__name__
    return result
