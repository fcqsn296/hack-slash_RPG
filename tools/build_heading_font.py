# -*- coding: utf-8 -*-
"""
見出し用の明朝（しっぽり明朝 B1 Bold）を、ゲームに出てくる字だけに絞って作る。

── なぜ絞るのか ──
元の字体は 15MB ある。file:// で開け、オフラインでも動くことが要件なので、
外から読まずに同梱する。全部入れると事前キャッシュが倍近くに膨らむので、
data/・content/・src/・index.html に出てくる字だけにした（約1,500字・約420KB）。

── 足りない字が出たら ──
名前に新しい字を使うと、その字だけ端末のゴシックで出て、1つの名前の中で字体が混ざる。
検証テストが assets/fonts/hs-mincho-chars.txt とデータの字を突き合わせて落とすので、
そのときはこれを回し直す。

使い方:
    pip install fonttools brotli
    python tools/build_heading_font.py            # 作り直す（元の字体を取得してから絞る）
    python tools/build_heading_font.py --check    # 足りない字が無いかだけ見る（fonttools 不要）

元の字体: google/fonts の ofl/shipporiminchob1（SIL Open Font License 1.1）。
許諾文は assets/fonts/OFL.txt に同梱する（OFL の条件）。
"""
from __future__ import unicode_literals
import hashlib
import io
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'fonts')
FONT_OUT = os.path.join(OUT_DIR, 'hs-mincho-bold.woff2')
CHARS_OUT = os.path.join(OUT_DIR, 'hs-mincho-chars.txt')
SRC_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/ShipporiMinchoB1-Bold.ttf'
OFL_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/OFL.txt'
# 取得した元の字体が変わっていないかを見る。変わっていたら字形が変わりうるので止まる。
SRC_SHA256 = 'd20f3981afb8bceda5fdf8f0fb29ba51eb21518644612ccd8a183e5bd433e25a'

# 記号や全角数字は、データに無くても画面で使う
EXTRA = '０１２３４５６７８９％＋－×÷・…「」『』（）【】〈〉《》、。！？：；ー〜→←↑↓★☆◆◇■□●○▲△▼▽'


def strip_comments(src):
    """JS のコメントを落とす。コメントの字まで入れると、使わない字で字体が膨らむ。"""
    src = re.sub(r'/\*[\s\S]*?\*/', '', src)
    return re.sub(r'(^|[^:\\])//[^\n]*', r'\1', src)


def used_chars():
    files = [os.path.join(ROOT, 'index.html')]
    # content/ は拡張コンテンツ（追加のキャラなど）。index.html が読むので名前が画面に出る。
    # 最初はここを見ておらず、展・扇・麗・優・律の5字が明朝から漏れていた（検証テストが見つけた）。
    for sub in ('data', 'content', os.path.join('src', 'ui'), os.path.join('src', 'core'), 'src'):
        d = os.path.join(ROOT, sub)
        for name in sorted(os.listdir(d)):
            if name.endswith('.js'):
                files.append(os.path.join(d, name))
    chars = set(chr(c) for c in range(0x20, 0x7f))
    chars.update(EXTRA)
    for f in files:
        with io.open(f, encoding='utf-8') as fh:
            text = strip_comments(fh.read())
        chars.update(c for c in text if ord(c) >= 0x3000)
    return ''.join(sorted(chars))


def check():
    have = set(io.open(CHARS_OUT, encoding='utf-8').read())
    missing = [c for c in used_chars() if c not in have]
    if missing:
        print('明朝に無い字が %d 字ある: %s' % (len(missing), ''.join(missing[:60])))
        print('python tools/build_heading_font.py で作り直すこと')
        return 1
    print('見出しの明朝は足りている（%d 字）' % len(have))
    return 0


def build():
    chars = used_chars()
    os.makedirs(OUT_DIR, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, 'src.ttf')
        urllib.request.urlretrieve(SRC_URL, src)
        digest = hashlib.sha256(open(src, 'rb').read()).hexdigest()
        if digest != SRC_SHA256:
            print('元の字体が変わっている（%s）。字形を確かめてから SRC_SHA256 を更新すること' % digest)
            return 1
        text = os.path.join(tmp, 'chars.txt')
        io.open(text, 'w', encoding='utf-8').write(chars)
        subprocess.check_call([
            sys.executable, '-m', 'fontTools.subset', src,
            '--text-file=' + text, '--flavor=woff2', '--output-file=' + FONT_OUT,
            '--layout-features=*', '--no-hinting',
        ])
    urllib.request.urlretrieve(OFL_URL, os.path.join(OUT_DIR, 'OFL.txt'))
    io.open(CHARS_OUT, 'w', encoding='utf-8').write(chars)
    print('%s: %d 字 / %d KB' % (os.path.relpath(FONT_OUT, ROOT), len(chars), os.path.getsize(FONT_OUT) // 1024))
    print('  ★ ファイルを足した・変えたら build_precache.py → bump_cache_version.py（main へ出すとき）')
    return 0


if __name__ == '__main__':
    sys.exit(check() if '--check' in sys.argv else build())
