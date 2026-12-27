# Integrated into the pinned Desk qa.py by setup_video_desk.
def check_heard(video, folder, lay, issues, info):
    import tempfile
    if not lay or not lay.get('captions') or not lay.get('words'):
        return
    py = os.path.join(ROOT, '.tools/venv-transcribe', 'Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    issue = 'Could not listen to the finished video. Check the local speech tools.'
    try:
        # A fresh, private output avoids trusting an old transcript with a newer file time.
        with tempfile.TemporaryDirectory(dir=folder) as work:
            output = os.path.join(work, 'heard.json')
            subprocess.run([py, os.path.join(ROOT, 'pipeline/transcribe.py'), video, output,
                            os.path.join(ROOT, '.tools/transcribe-models'), '--clean'],
                           capture_output=True, check=True, timeout=600)
            heard = json.loads(Path(output).read_text(encoding='utf8'))['words']
            info['heard_words'] = len(heard)
            issue = compare_speech(lay['words'], [(w['text'], w['start'], w['end']) for w in heard])
            os.replace(output, os.path.join(folder, 'heard.json'))
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        pass
    if issue:
        issues.append(dict(check='captions-heard', level=FAIL, msg=issue,
                           fix='Listen at the reported time and check the caption against the recording.'))
