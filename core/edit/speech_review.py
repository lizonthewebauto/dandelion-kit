"""Compare two independently timed tracks. Never give a listener the captions."""
import json
import math
import re
import sys
import unicodedata

_SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
_TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split()
_VALUES = {word: n for n, word in enumerate(_SMALL)}
_VALUES.update({word: 10 * n for n, word in enumerate(_TENS, 2)})
_PAIRS = {('a', 'lot'): 'alot', ('can', 'not'): 'cannot', ('web', 'site'): 'website'}
_PARTS = re.compile(r"\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+|[^\W\d_]+(?:'[^\W\d_]+)*|[^\s]", re.UNICODE)


def _tokens(track):
    previous = -1
    for text, start, end in track:
        if not (math.isfinite(start) and math.isfinite(end) and 0 <= start <= end and start >= previous):
            raise ValueError('Invalid word times')
        previous = start
        text = unicodedata.normalize('NFKC', text).casefold().replace('’', "'").replace('−', '-')
        # A listener can emit "8" and ",000" separately. Preserve the actual comma.
        suffix = text.rstrip('.,!?:;')
        if re.fullmatch(r'(,\d{3})+', suffix):
            yield suffix, start, end
            continue
        for word in _PARTS.findall(text):
            if word not in '.,!?;:()[]“”"\'':
                yield ('percent' if word == '%' else word.replace(',', ''), start, end)


def _number(words):
    """Parse one English cardinal, without joining separate digit strings or rounding."""
    i = total = 0
    for scale, factor in [('million', 1000000), ('thousand', 1000), ('', 1)]:
        j = i
        if j >= len(words):
            break
        part = 0
        if 1 <= _VALUES.get(words[j], 0) <= 9 and words[j+1:j+2] == ['hundred']:
            part = _VALUES[words[j]] * 100
            j += 2
        if j < len(words) and words[j] in _VALUES and (not part or words[j] != 'zero'):
            value = _VALUES[words[j]]
            part += value
            j += 1
            if value >= 20:
                k = j + (words[j:j+1] == ['-'])
                if k < len(words) and 1 <= _VALUES.get(words[k], 0) <= 9:
                    part += _VALUES[words[k]]
                    j = k + 1
        if j == i:
            break
        if scale and (not part or words[j:j+1] != [scale]):
            continue
        total += part * factor
        i = j + bool(scale)
        if not part:
            break
    return str(total), i


def _groups(track):
    tokens = list(_tokens(track))
    i = 0
    while i < len(tokens):
        word, start, end = tokens[i]
        # Only combine a short, continuous phrase. Preserve its real time interval.
        nearby = [word]
        for other, a, b in tokens[i+1:i+9]:
            if a - end > .25 or b - start > 3.5:
                break
            nearby.append(other)
            end = b
        n = 1
        if word in _VALUES:
            word, n = _number(nearby)
        elif re.fullmatch(r'\d{1,3}', word):
            while n < len(nearby) and re.fullmatch(r'(,\d{3})+', nearby[n]):
                word += nearby[n].replace(',', '')
                n += 1
        elif tuple(nearby[:2]) in _PAIRS:
            word, n = _PAIRS[tuple(nearby[:2])], 2
        if re.fullmatch(r'\d+(?:\.\d+)?', word) and nearby[n:n+1] == ['percent']:
            word += '%'
            n += 1
        yield word, start, tokens[i+n-1][2], n
        i += n


def compare_speech(captions, heard):
    """One-to-one, in order. Fail on a single unexplained change, even in a long clip."""
    from itertools import zip_longest
    try:
        left, right = list(_groups(captions)), list(_groups(heard))
    except (ValueError, TypeError, AttributeError):
        return 'Invalid word times. Check the audio and captions.'
    if not left or not right:
        return 'No timed speech to compare. Check the audio and captions.'
    # Dollar signs on displayed figures may be silent. Never strip another currency,
    # change the number or discard a spoken unit like percent.
    def amounts(items):
        out = []
        for item in items:
            if out and out[-1][0] == '$' and item[0].isdigit() and item[1] - out[-1][2] <= .25:
                out[-1] = ('$' + item[0], out[-1][1], item[2], item[3]+1)
            elif out and item[0] in ('dollar', 'dollars') and out[-1][0].isdigit() and item[1] - out[-1][2] <= .25:
                out[-1] = ('usd:' + out[-1][0], out[-1][1], item[2], out[-1][3]+1)
            else:
                out.append(item)
        return out

    pairs = list(zip_longest(amounts(left), amounts(right)))

    def match(a, b):
        if not a or not b or abs(a[1]-b[1]) > .600001 or abs(a[2]-b[2]) > .600001:
            return False
        caption, heard = a[0], b[0]
        if caption.startswith('$') and heard.isdigit():
            return caption[1:] == heard
        return caption.replace('usd:', '$') == heard.replace('usd:', '$')

    def neighbor(i, j):
        if not 0 <= j < len(pairs) or not match(*pairs[j]) or pairs[j][0][0] in _PAIRS.values():
            return False
        before, after = pairs[min(i, j)], pairs[max(i, j)]
        return all(0 <= y[1] - x[2] <= .6 for x, y in zip(before, after))

    for i, (a, b) in enumerate(pairs):
        if not match(a, b):
            visible = a[0].replace('usd:', '$') if a else '(end)'
            spoken = b[0].replace('usd:', '$') if b else '(end)'
            return f'At {(a or b)[1]:.2f}s the caption says "{visible}" and the listener heard "{spoken}". Check the words and timing.'
        if a[0] in _PAIRS.values() and a[3] != b[3]:
            if not neighbor(i, i-1) and not neighbor(i, i+1):
                return f'At {a[1]:.2f}s the word break has no nearby matching context.'
    return None


if __name__ == '__main__':
    data = json.load(sys.stdin)
    print(json.dumps({'issue': compare_speech(data['captions'], data['heard'])}))
