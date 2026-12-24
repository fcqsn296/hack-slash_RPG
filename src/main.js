// @ts-check
/**
 * アプリ本体 — 画面遷移と報酬の受け渡し。
 * ゲームループは「拠点 ⇄ 戦闘」の往復のみ (§2)。
 */
(function (RPG) {
  'use strict';
  const { h, $, replace } = RPG.dom;
  const W = RPG.widgets;

  /** @type {any} */
  let currentBattle = null;

  function boot() {
    const save = RPG.state.load();
    // 起動時の控えを残す（前回から時間が経っているときだけ）
    RPG.savefile.backupOnBoot();

    // アップデートで報酬が増えたクエストの取りこぼしをここで配る (§10.3)。
    // 既にクリア済みの人が、後から足した報酬を永久に受け取れないのを防ぐ。
    const pending = RPG.quest.claimPending();

    refreshTopbar();
    showBase();
    // 初回起動時は主人公の名前を尋ねる (§8.1)
    if (!save.named) showNameDialog('ch_hero', { firstTime: true });

    for (const p of pending) {
      toast(`${p.name}: 追加報酬を受け取りました — ${p.lines.join(' ／ ')}`);
    }
  }

  /**
   * 主人公の名前入力ダイアログ。
   * @param {string} charId
   * @param {{firstTime?: boolean, onDone?: () => void}} [opts]
   */
  function showNameDialog(charId, opts) {
    opts = opts || {};
    const def = RPG.data.characters[charId];
    const current = RPG.state.charName(charId);

    const input = /** @type {HTMLInputElement} */ (h('input.name-input', {
      type: 'text',
      value: opts.firstTime ? '' : current,
      placeholder: def.defaultName,
      maxlength: String(RPG.state.NAME_MAX),
      autocomplete: 'off',
      spellcheck: 'false',
    }));

    const error = h('p.name-error');
    const overlay = h('div.modal-overlay');

    function close() {
      overlay.classList.add('is-out');
      setTimeout(() => overlay.remove(), 180);
    }

    function commit() {
      const res = RPG.state.setCharName(charId, input.value);
      if (!res.ok) {
        error.textContent = res.reason || '入力が正しくありません';
        input.focus();
        return;
      }
      close();
      toast(`主人公の名前を「${res.name}」に決めました`);
      showBase();
      if (opts.onDone) opts.onDone();
    }

    function useDefault() {
      RPG.state.setCharName(charId, def.defaultName);
      close();
      showBase();
      if (opts.onDone) opts.onDone();
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      if (e.key === 'Escape' && !opts.firstTime) { e.preventDefault(); close(); }
    });

    overlay.appendChild(
      h('div.modal',
        h('div.modal-art', W.portrait(def, 'lg')),
        h('h2', { text: opts.firstTime ? '主人公の名前を決めてください' : '名前を変更' }),
        h('p.modal-sub', { text: `${def.title}。${RPG.state.NAME_MAX}文字まで。` }),
        input,
        error,
        h('div.modal-actions',
          W.button(opts.firstTime ? 'この名前で始める' : '決定', commit, { variant: 'primary' }),
          W.button(opts.firstTime ? `「${def.defaultName}」でいい` : 'キャンセル',
            opts.firstTime ? useDefault : close, { variant: 'ghost' })
        )
      )
    );

    document.body.appendChild(overlay);
    setTimeout(() => input.focus(), 30);
  }

  /**
   * 上部バーの高さを測って渡す (§14)。
   *
   * ビルド画面の残りSPは sticky で貼り付けているが、上部バーも sticky で
   * 重なりも上（z-index 40 対 12）。**SPが上部バーの下へ潜り込んで**、
   * 見えているのは下端の「振り直す」だけ、という状態になっていた。
   *
   * 上部バーは通貨が増えると折り返して高さが変わるので、
   * 固定値を書かずに実測した値を CSS 変数で渡す。
   */
  window.addEventListener('resize', () => measureTopbar());

  function measureTopbar() {
    const bar = $('#topbar');
    if (bar) {
      const h = Math.round(bar.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--topbar-h', h + 'px');
    }
    // 下部のタブバーも同じ理由で実測して渡す。
    // PCで列を独立してスクロールさせるとき、列の高さは
    // 「画面の高さ − 上部バー − タブバー」で決まる。
    // タブバーの高さは safe-area のぶん端末で変わるので、固定値を書けない。
    const rail = document.querySelector('.tab-rail');
    if (rail) {
      const rh = Math.round(rail.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--rail-h', rh + 'px');
    }
  }

  function refreshTopbar() {
    const save = RPG.state.get();
    const boxTotal = Object.keys(save.boxes).reduce((s, k) => s + save.boxes[k], 0);
    requestAnimationFrame(measureTopbar);

    // いまどちらの育成にいるか。**物語のときだけ**出す。
    // 数字（所持金・宝箱）は上部に出ているのに、それがどちらのものかは
    // どこにも書いていなかった。周回側では既定なので出さない。
    const story = RPG.state.mode() === 'story';
    replace($('#topbar-left'),
      h('span.logo', { text: '灰銀の継承者' }),
      // 周回側は既定なので何も出さない。以前は字間を空けた英字（HACK & SLASH）を置いていたが、
      // 情報を持たない飾りのラベルだった（UIの洗練 2026-12）。
      story
        ? h('span.mode-badge', { text: '物語モード', title: '周回側の進行は別に残っています' })
        : null
    );

    replace($('#topbar-right'),
      h('div.currency',
        W.icon('coin', { size: '15px', color: 'var(--currency)' }),
        h('b', { text: save.gold.toLocaleString() }),
        h('span', { text: 'G' })
      ),
      h('div.currency',
        W.icon('tab-identify', { size: '15px', color: '#f0a35a' }),
        h('b', { text: String(boxTotal) })
      ),
      // オート回数 (§10.5)。手動は消費しないので、ここが減るのはオートを使ったときだけ。
      (function () {
        const st = RPG.autolimit.status();
        return h('div.currency' + (st.charges === 0 ? '.is-empty' : ''), {
          title: st.full
            ? `オート回数 ${st.charges} / ${st.max}（満タン）`
            : `オート回数 ${st.charges} / ${st.max}　次の回復まで ` +
              RPG.dispatch.formatDuration(st.nextMs) + '\n手動で戦うぶんには消費しません。',
        },
          W.icon('tab-sortie', { size: '15px', color: st.charges === 0 ? 'var(--danger)' : 'var(--accent)' }),
          h('b', { text: String(st.charges) }),
          h('span', { text: '/ ' + st.max })
        );
      })(),
      W.button('データ', () => showDataDialog(), { variant: 'ghost', title: 'セーブの書き出し・読み込み・初期化' })
    );
  }

  /**
   * 画面はいつも1つだけ (§20.7)。
   *
   * ── なぜ関数にするのか ──
   * 「隠すほうを1行ずつ書く」形にしていたら、`showBase()` だけが
   * **#screen-map を隠し忘れていた**。物語の探索中に「拠点へ戻る」を押すと
   * 地図の上に拠点が重なり、装備も育成も触れない状態になっていた。
   * 出したい画面を1つ渡すだけにして、隠し忘れが起きる余地を消す。
   *
   * ── 見えなくするだけでは足りなかった ──
   * 上の修正で**重なりは消えたが、鍵盤は地図に届いたまま**だった。
   * 地図の操作は `window` の keydown に付いているので、隠しても外れない。
   * 実際、拠点で装備を触っているつもりで矢印キーを押すと、映っていない地図の上を
   * 主人公が歩き、遭遇して戦闘へ叩き込まれる。Enter を押せば階段が発動して
   * 別のマップへ移動していた（mp_vault → mp_deep を実測）。
   *
   * 呼び忘れた場所を1つ直すのではなく、**画面を切り替える一箇所で外す**。
   * 地図以外を出すなら、地図の操作は必ず外れる——呼び忘れの余地がなくなる。
   *
   * @param {string} id
   */
  function showOnly(id) {
    for (const s of ['screen-base', 'screen-battle', 'screen-map', 'screen-story']) {
      const el = document.getElementById(s);
      if (el) el.classList.toggle('hidden', s !== id);
    }
    // 戦闘中だけ上部バーを畳む目印 (§14.3)。
    //
    // 狭い画面では上部バーが103pxあり、640pxの1/6を占める。
    // ところが戦闘中に要るものが何も無い——所持金と宝箱は戦闘では動かず
    // （払い出しは結果画面に出る）、オートの残量は戦闘側のトグルが
    // 「オート (20)」として出している。データ画面も戦闘中には開かない。
    //
    // 隠すのは狭い画面だけ（styles.css 側で絞っている）。PCでは余裕がある。
    document.body.classList.toggle('in-battle', id === 'screen-battle');

    // unmount は何度呼んでも安全（keyHandler が無ければ何もしない）。
    if (id !== 'screen-map' && RPG.ui.worldmap) RPG.ui.worldmap.unmount();
  }

  function showBase() {
    // 拠点へ戻ったら連戦を必ず止める (§10.5)。
    // **止めないと、拠点に居るのに次の周回が始まる。**
    if (RPG.ui.battle && RPG.ui.battle.stopChain) RPG.ui.battle.stopChain();
    showOnly('screen-base');
    RPG.ui.base.render($('#screen-base'));
    refreshTopbar();
  }

  /**
   * セーブデータの管理ダイアログ。
   * 書き出し／読み込み／自動バックアップからの復元／初期化をここにまとめる。
   */
  /**
   * 読めなかったセーブの救済 (§16)。
   *
   * 更新でセーブが読めなくなった場合、ゲームは新規データで始まる。
   * このとき元の中身は捨てずに退避してあるので、ここから戻せるようにする。
   * コードを前の版に巻き戻しても消えた localStorage は復活しないため、
   * 「巻き戻しでは救えない壊れ方」に対する唯一の受け皿になる。
   *
   * @param {(msg: string) => void} say
   * @param {HTMLTextAreaElement} textarea 取り出した中身を表示する欄
   */
  function rescuedSection(say, textarea) {
    const info = RPG.state.rescued();
    if (!info) return null;

    return h('div.data-section.data-rescue',
      h('h3', { text: '⚠ 読み込めなかったデータがあります' }),
      h('p.hint.hint-sm', {
        text: `${new Date(info.at).toLocaleString('ja-JP')} — ${info.reason}\n` +
          '中身は消さずに取ってあります。下から復元を試せます。',
      }),
      h('div.data-actions',
        W.button('復元を試す', () => {
          // 退避されたのは「版が合わずに読めなかった」中身。
          // 通常の validate() を使うと、退避した原因と同じ理由でここでも弾かれる。
          const check = RPG.savefile.validateRescued(info.raw);
          if (!check.ok) {
            say('この内容は復元できません: ' + check.reason);
            return;
          }
          const note = check.coerced
            ? '\n\n※ 形式が古いため、現在の形式へ読み替えて復元します。'
            : '';
          if (!confirm(`次の内容に置き換えます。\n\n${RPG.savefile.summarize(check.save)}${note}\n\n` +
            '今のデータは控えに残ります。よろしいですか？')) return;
          RPG.savefile.backup('救済の直前');
          RPG.state.replaceSave(check.save);
          RPG.state.discardRescued();
          say('復元しました');
          location.reload();
        }, { variant: 'primary' }),
        W.button('テキストとして取り出す', () => {
          textarea.value = info.raw;
          textarea.focus();
          textarea.select();
          say('選択しました。Ctrl+C でコピーできます');
        }, { variant: 'ghost' }),
        W.button('破棄する', () => {
          if (!confirm('退避してあるデータを完全に削除します。元に戻せません。よろしいですか？')) return;
          RPG.state.discardRescued();
          say('破棄しました');
        }, { variant: 'ghost' })
      )
    );
  }

  /**
   * いま動いている版を表示する行 (§14)。
   *
   * Service Worker に聞く。ページ側に版を書き写すと、上げ忘れて
   * **嘘の版を表示する**ようになるので、聞きに行く形にしてある。
   * 待機中の新しい版があれば、それも知らせる（押せば当たる）。
   */
  function versionLine() {
    const el = h('p.data-version', { text: '版を確認しています…' });
    if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
      el.textContent = '版: 直接開いています（更新の仕組みは働きません）';
      return el;
    }
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => {
      const v = ev.data && ev.data.version;
      el.textContent = '版: ' + (v || '不明');
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg && reg.waiting) {
          el.textContent += '（新しい版が待機中。下の「更新する」で当たります）';
          el.classList.add('is-stale');
        }
      });
    };
    navigator.serviceWorker.controller.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
    // 古い版の Service Worker は GET_VERSION を知らないので返事が来ない。
    // その場合こそ「更新が届いていない」ので、そう言い切ってよい。
    setTimeout(() => {
      if (el.textContent === '版を確認しています…') {
        el.textContent = '版: 古い版で動いています（更新が届いていません）';
        el.classList.add('is-stale');
      }
    }, 1500);
    return el;
  }

  function showDataDialog() {
    const overlay = h('div.modal-overlay');
    const status = h('p.data-status');

    function close() {
      overlay.classList.add('is-out');
      setTimeout(() => overlay.remove(), 180);
    }

    /**
     * @param {string} text
     * @param {boolean} [bad]
     */
    function say(text, bad) {
      status.textContent = text;
      status.classList.toggle('is-bad', !!bad);
    }

    const textarea = /** @type {HTMLTextAreaElement} */ (h('textarea.data-text', {
      spellcheck: 'false',
      placeholder: 'ここにセーブデータのテキストを貼り付けて「テキストから読み込む」',
    }));

    const fileInput = /** @type {HTMLInputElement} */ (h('input', {
      type: 'file', accept: 'application/json,.json', style: { display: 'none' },
    }));
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      RPG.savefile.readFile(file)
        .then((text) => applyImport(text, file.name))
        .catch((e) => say(e.message, true));
    });

    /**
     * @param {string} text
     * @param {string} from
     */
    function applyImport(text, from) {
      const check = RPG.savefile.validate(text);
      if (!check.ok) { say(check.reason || '読み込めませんでした', true); return; }

      const ok = confirm(
        `次の内容で現在のデータを置き換えます。\n\n${RPG.savefile.summarize(check.save)}\n\n` +
        '今のデータは自動的に控えへ残ります。よろしいですか？'
      );
      if (!ok) return;

      const result = RPG.savefile.importFrom(text);
      if (!result.ok) { say(result.reason || '読み込めませんでした', true); return; }
      close();
      refreshTopbar();
      showBase();
      toast(`${from} から読み込みました`);
    }

    const backups = RPG.savefile.listBackups();
    const save = RPG.state.get();

    overlay.appendChild(
      h('div.modal.modal-wide',
        h('h2', { text: 'データ管理' }),
        h('p.modal-sub', { text: RPG.savefile.summarize(save) }),

        // いま動いている版 (§14)。
        //
        // ── なぜここに出すのか ──
        // 端末が何版で動いているかを知る手段がどこにも無かった。
        // 「実装したはずの機能が出てこない」という報告が何度も来ていて、
        // そのたびに原因は古いキャッシュが配られ続けていたこと。
        // 版が見えれば「更新が届いていないだけ」だと一目で切り分けられる。
        //
        // 版は sw.js の CACHE_VERSION が唯一の出どころ。聞きに行って答えを貼る。
        versionLine(),

        // 読めなかったセーブが退避されているときだけ出す (§16)。
        // 黙って新規データで始まると、プレイヤーは「消えた」としか分からない。
        rescuedSection(say, textarea),

        h('div.data-section',
          h('h3', { text: '書き出す' }),
          h('p.hint.hint-sm', { text: 'ブラウザのデータが消えても復元できるよう、控えを手元に保存しておけます。' }),
          h('div.data-actions',
            W.button('ファイルに保存', () => {
              const name = RPG.savefile.download();
              say(`${name} を書き出しました`);
            }, { variant: 'primary' }),
            W.button('テキストを表示', () => {
              textarea.value = RPG.savefile.toText();
              textarea.focus();
              textarea.select();
              say('テキストを選択しました。Ctrl+C でコピーできます');
            }, { variant: 'ghost' })
          )
        ),

        h('div.data-section',
          h('h3', { text: '読み込む' }),
          h('p.hint.hint-sm', { text: '読み込む前に、今のデータは自動で控えに残ります。' }),
          h('div.data-actions',
            W.button('ファイルから読み込む', () => fileInput.click(), { variant: 'primary' }),
            W.button('テキストから読み込む', () => applyImport(textarea.value, '貼り付けたテキスト'), { variant: 'ghost' })
          ),
          textarea,
          fileInput
        ),

        h('div.data-section',
          h('h3', { text: `自動バックアップ（最大${RPG.savefile.MAX_BACKUPS}件）` }),
          backups.length === 0
            ? h('p.hint.hint-sm', { text: 'まだ控えがありません。起動時と、読み込み・初期化の直前に自動で作られます。' })
            : h('div.backup-list', backups.map((/** @type {any} */ b, /** @type {number} */ i) =>
                h('div.backup-row',
                  h('div.backup-info',
                    h('span.backup-when', { text: new Date(b.at).toLocaleString('ja-JP') + '（' + b.reason + '）' }),
                    h('span.backup-sum', { text: b.summary })
                  ),
                  W.button('この時点に戻す', () => {
                    if (!confirm(`この時点に戻します。\n\n${b.summary}\n\n今のデータも控えに残ります。よろしいですか？`)) return;
                    const result = RPG.savefile.restoreBackup(i);
                    if (!result.ok) { say(result.reason || '戻せませんでした', true); return; }
                    close();
                    refreshTopbar();
                    showBase();
                    toast('バックアップから復元しました');
                  }, { variant: 'ghost' })
                )
              ))
        ),

        // ── 更新 (§15) ──
        // 新しい版は「待機中」になり、タブを全部閉じるまで動き出さない。
        // 知らせのバーを閉じてしまった人や、そもそも出ていない人が
        // 自分で確かめられる場所を用意しておく。
        h('div.data-section',
          h('h3', { text: '更新' }),
          h('p.hint.hint-sm', {
            text: '新しい版が出ているか確かめます。'
              + '見つかれば画面の下に知らせが出るので、そこから適用してください。',
          }),
          W.button('更新を確認', () => {
            if (!('serviceWorker' in navigator)) { say('この環境では確認できません', true); return; }
            say('確認しています…');
            navigator.serviceWorker.getRegistration()
              .then((reg) => {
                if (!reg) { say('まだ登録されていません。少し待ってから試してください', true); return; }
                // 待機中の版が既にあるなら、その場で入れ替える。
                if (reg.waiting) {
                  say('新しい版があります。入れ替えます…');
                  reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                  setTimeout(() => location.reload(), 1200);
                  return;
                }
                return reg.update().then(() => {
                  say(reg.waiting || reg.installing
                    ? '新しい版が見つかりました。下の知らせから適用できます'
                    : 'すでに最新です');
                });
              })
              .catch(() => say('確認できませんでした', true));
          }, { variant: 'ghost' }),
          // どうしても直らないときの最終手段。
          // セーブは localStorage にあるので、これで消えることはない。
          W.button('保存された古い版を消して読み直す', () => {
            if (!confirm('端末に残っている古い版を消して読み込み直します。セーブデータは消えません。')) return;
            const done = () => location.reload();
            const jobs = [];
            if ('serviceWorker' in navigator) {
              jobs.push(navigator.serviceWorker.getRegistrations()
                .then((rs) => Promise.all(rs.map((r) => r.unregister()))));
            }
            if (window.caches) {
              jobs.push(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
            }
            Promise.all(jobs).then(done, done);
          }, { variant: 'ghost' })
        ),

        h('div.data-section.is-danger',
          h('h3', { text: '初期化' }),
          h('p.hint.hint-sm', { text: '最初からやり直します。直前の状態は控えに残るので、間違えても戻せます。' }),
          W.button('データを初期化', () => {
            if (!confirm('セーブデータを消して最初からやり直しますか？\n直前の状態は控えに残ります。')) return;
            RPG.savefile.backup('初期化前');
            RPG.state.reset();
            close();
            refreshTopbar();
            showBase();
            toast('データを初期化しました');
          }, { variant: 'ghost' })
        ),

        status,
        h('div.modal-actions', W.button('閉じる', close, { variant: 'ghost' }))
      )
    );

    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    document.body.appendChild(overlay);
  }

  /**
   * @param {string} fieldId
   * @param {number} waves
   * @param {boolean} [bossFinale] 最終ウェーブをボスにするか (§10.1)
   * @param {string[] | null} [aspectIds] 異相 (§22)。1軸につき1つまで重ねられる。
   *   選んでいなければ従来どおり。
   */
  function startBattle(fieldId, waves, bossFinale, aspectIds) {
    const party = RPG.state.partyUnits();
    // 相は出撃ごとに選ぶ。**保存するのはここだけ**で、
    // フィールド側に持たせない。持たせると「選んだまま周回していた」が
    // 起きるので、周回のしやすさを変えないという前提が崩れる。
    //
    // 文字列で渡されても受ける。古いセーブの lastSortie.aspectId が
    // 文字列なので、**そこを酥としたとたんに相が黙って消える**。
    const ids = !aspectIds ? [] : (Array.isArray(aspectIds) ? aspectIds : [aspectIds]);
    currentBattle = RPG.battle.start({ fieldId, waves, party, bossFinale, aspectIds: ids });
    RPG.state.get().stats.battles++;
    RPG.state.rememberSortie({ fieldId, waves, bossFinale: bossFinale !== false, aspectIds: ids });
    RPG.state.persist();

    showOnly('screen-battle');
    RPG.ui.battle.mount($('#screen-battle'), currentBattle);
  }

  /**
   * クエストへ出撃する (§10.3)。
   * 縛り条件を満たしていなければ理由を出して何もしない。
   * @param {string} questId
   */
  function startQuest(questId) {
    const quest = RPG.quest.def(questId);
    if (!quest) return;

    const gate = RPG.quest.unlocked(quest);
    if (!gate.ok) { toast(gate.reason || '未解放'); return; }

    const check = RPG.quest.checkParty(quest);
    if (!check.ok) { toast(check.reasons[0]); return; }

    // オート禁止のクエストは、設定が残っていても強制的に手動へ戻す
    if (quest.rules && quest.rules.noAuto) RPG.state.updateSettings({ auto: false });

    const party = RPG.state.partyUnits();
    currentBattle = RPG.battle.start({
      fieldId: quest.fieldId, waves: quest.waves, party,
      bossFinale: quest.bossFinale !== false, quest,
    });
    RPG.state.get().stats.battles++;
    RPG.state.persist();

    showOnly('screen-battle');
    RPG.ui.battle.mount($('#screen-battle'), currentBattle);
  }

  /**
   * エンドレスタワーの今の階へ挑む (§10.7)。
   * HPは前の階から持ち越されるので、パーティの組み立ては RPG.tower に任せる。
   */
  function startTowerFloor() {
    const battle = RPG.tower.enter();
    if (!battle) { toast('挑戦を開始できません'); return; }
    currentBattle = battle;
    RPG.state.get().stats.battles++;
    RPG.state.persist();

    showOnly('screen-battle');
    RPG.ui.battle.mount($('#screen-battle'), currentBattle);
  }

  /**
   * マップ探索を開く (§20)。
   * ストーリー側のプロファイルでしか成立しないので、モードを揃えてから入る。
   * @param {string} [mapId] 省略すると続きから
   * @param {{x: number, y: number}} [at]
   */
  function showMap(mapId, at) {
    RPG.state.setMode('story');
    if (mapId) RPG.worldmap.enter(mapId, at);

    // まだ再生していないシーンがあれば、歩かせる前にそちらを流す (§20.2)。
    // 探索へ戻すのは読み終わってから。先に地図を出すと、
    // 台詞が始まる前に歩けてしまって順番が崩れる。
    //
    // 帯を先に直しておく。ここで抜けると下の refreshTopbar に届かないので、
    // **最初のシーンを読んでいるあいだだけ周回側の所持金が出ていた**。
    // データは分かれているので表示だけの話だが、モードが漏れているように見える。
    if (playPendingScene()) {
      refreshTopbar();
      return;
    }

    // 章の導入で enterMap が入る作りなので、シーンを消化した後でも
    // まだ現在地が無いことがある。そのときだけ既定のマップへ落とす。
    if (!RPG.worldmap.current()) RPG.worldmap.enter('mp_forge');

    showOnly('screen-map');
    refreshTopbar();
    RPG.ui.worldmap.mount($('#screen-map'));
  }

  /**
   * 物語を開く (§20.2)。拠点の入口から呼ぶ。
   * 章が始まっていなければ始めてから、続きの場所へ入る。
   */
  function showStory() {
    // ── 初めて入るときだけ確かめる ──
    // 物語は別プロファイル（§7）なので、入った瞬間に仲間も装備も所持金も
    // 別のものに切り替わる。周回側は残っているのだが、画面上は
    // **所持金が0になったように見える**ので「消えた」と思われる。
    // 2回目からは黙って入る（毎回聞かれるほうが煩わしい）。
    if (!RPG.story.status()) {
      const ok = confirm(
        '物語はもうひとつの育成です。\n\n'
        + '・仲間、装備、所持金、レベルはすべて別。周回側のものは持ち込めません\n'
        + '・周回側の進行はそのまま残ります。いつでも「拠点へ戻る」で戻れます\n\n'
        + '始めますか？'
      );
      if (!ok) return;
    }
    RPG.state.setMode('story');
    RPG.story.start();
    showMap();
  }

  /**
   * 溜まっているシーンがあれば再生する。
   *
   * @returns {boolean} 再生したなら true（呼び出し側は画面を触らずに戻ること）
   */
  function playPendingScene() {
    const scene = RPG.story.pending();
    if (!scene) return false;

    RPG.ui.worldmap.unmount();
    showOnly('screen-story');

    // 記録 (§13.2) は物語の進行から導出するので、増えたことを誰も知らせない。
    // 拾った実感が要るのはここなので、**再生の前後で差を取って**知らせる。
    //
    // シーンの前に控えるのは、シーンを起こした旗そのものが記録の解放条件に
    // なっているため（例: gnaw_slain は ch1_boss を起こし、同時に
    // 「ガルクの未消化物」を開ける）。finish の後だけを見ても差が出ない。
    const heldBefore = new Set(RPG.codex.records()
      .filter((/** @type {any} */ r) => r.held).map((/** @type {any} */ r) => r.id));

    RPG.ui.story.play($('#screen-story'), scene, () => {
      const res = RPG.story.finish(scene);
      if (res.cleared) {
        const c = RPG.story.chapterDef(res.cleared);
        toast(`${c ? c.name : res.cleared} クリア`);
      }
      for (const r of RPG.codex.records()) {
        if (r.held && !heldBefore.has(r.id)) toast(`記録を手に入れた — ${r.def.name}`);
      }
      // then.enterMap があればそこへ。無ければ今いる場所へ戻る。
      showMap(res.enterMap);
    });
    return true;
  }

  /**
   * 読み返し (§20.6)。
   *
   * 本編の再生と違って **finish を呼ばない**。
   * 呼ぶと then が二度目に走り、章が勝手に進んだり印が立ち直したりする。
   * ここは読むだけで、進行には一切触れない。
   *
   * @param {any} scene
   */
  function replayScene(scene) {
    if (!scene) return;
    showOnly('screen-story');
    RPG.ui.story.play($('#screen-story'), scene, () => {
      // 隠すのは showBase() がまとめて行う (§20.7)
      // 読み終えたら図鑑へ返す。呼んだ場所へ戻らないと、探し直しになる。
      RPG.ui.base.activeTab = 'codex';
      showBase();
    });
  }

  /**
   * ハクスラ側へ戻る (§20)。
   *
   * モードを戻さずに拠点を出すと、ストーリー側のプロファイル
   * （別のキャラ・別の所持金）のまま周回の画面が並ぶことになる。
   */
  function leaveStory() {
    RPG.ui.worldmap.unmount();
    RPG.ui.story.close();
    RPG.state.setMode('hack');
    // 隠すのは showBase() 側でまとめて行う (§20.7)
    showBase();
  }

  /**
   * マップ上の遭遇から戦闘へ入る (§20)。
   * 勝っても負けてもマップへ戻る。拠点へ吐き出すと探索が途切れる。
   * @param {any} enc
   */
  function startStoryBattle(enc, opts) {
    RPG.ui.worldmap.unmount();
    const party = RPG.state.partyUnits();
    currentBattle = RPG.battle.start({
      fieldId: enc.fieldId, waves: enc.waves || 1, party,
      bossFinale: enc.bossFinale === true,
      // 物語は周回用のフィールドを借りるので、章に合った敵レベルを渡せる。
      // 省略したときは今までどおりフィールドの既定値になる。
      enemyLv: enc.enemyLv || null,
      enemyScale: enc.enemyScale || null,
      rewardScale: enc.rewardScale || null,
    });
    currentBattle.fromMap = true;
    // 「もう一度」で同じ遭遇をやり直せるように、内容ごと控えておく。
    // フラグだけだと繰り返せず、通常の出撃に化けていた。
    currentBattle.mapEncounter = enc;
    // 決まった相手との戦い (§20.4)。勝ったときだけ印が立つ。
    // 負けても消えないので、育ててから挑み直せる。
    currentBattle.mapFlag = (opts && opts.mapFlag) || null;
    RPG.state.get().stats.battles++;
    RPG.state.persist();

    showOnly('screen-battle');
    RPG.ui.battle.mount($('#screen-battle'), currentBattle);
  }

  /**
   * 闘技場の挑戦を始める (§17)。
   * 1戦で完結する。報酬はレベル上限を伸ばす道具だけ。
   * @param {string} bossId
   * @param {{hard?: boolean}} [opts]
   */
  function startArena(bossId, opts) {
    const check = RPG.arena.canChallenge();
    if (!check.ok) { toast(check.reason || '挑戦できません'); return; }
    if (opts && opts.hard) {
      const gate = RPG.arena.canChallengeHard(bossId);
      if (!gate.ok) { toast(gate.reason || 'ハードはまだ挑戦できません'); return; }
    }

    const battle = RPG.arena.start(bossId, opts);
    currentBattle = battle;
    RPG.state.get().stats.battles++;
    RPG.state.persist();

    showOnly('screen-battle');
    RPG.ui.battle.mount($('#screen-battle'), currentBattle);
  }

  /**
   * 決着した戦闘の報酬をまとめて付与する (§10.1)。**1つの戦闘につき1回だけ**効く。
   * 装備の生成は行わず、宝箱の個数だけを加算する (§2.2)。
   *
   * ── なぜ決着した時点で払うのか ──
   * 以前は「拠点へ戻る」を押したとき（finishBattle）に払っていた。
   * そのため結果画面のままアプリを閉じる・再読み込みすると、
   * ゴールド・経験値・宝箱・初回クリア報酬が**まるごと消えていた**
   * （戦闘数だけは出撃時に数えているので増える）。
   * スマホでは結果を見てそのまま閉じるのが普通の動きなので、
   * 結果画面を出した時点（ui/battle.js の renderCommands）でここを呼ぶ。
   *
   * 画面は何度も描き直されるので、battle.settled で二重払いを止めている。
   * 結果画面のボタンは全部 finishBattle を通り、そこでもここを呼ぶが、
   * 払い済みなら何もしない。
   *
   * @param {any} battle
   */
  function settleBattle(battle) {
    if (!battle || !battle.finished || battle.settled) return;
    battle.settled = { boxCount: 0 };
    const save = RPG.state.get();
    // 手動ボーナスと経験値の分配はここで一括して決める (§10.1)
    const pay = RPG.economy.payout(battle, { partySize: Math.max(1, save.party.length) });

    RPG.state.addGold(pay.gold);
    for (const boxId of Object.keys(pay.boxes)) {
      RPG.state.addBox(boxId, pay.boxes[boxId]);
    }

    /** @type {string[]} */
    const levelUps = [];
    for (const id of save.party) {
      const gained = RPG.state.addExp(id, pay.expEach);
      if (gained > 0) levelUps.push(`${RPG.state.charName(id)} Lv${save.characters[id].level}`);
    }

    if (battle.victory) save.stats.wins++;
    RPG.codex.record(battle);   // 出会った敵を図鑑へ (§13)

    // タワーの階の判定。HPの持ち越しと到達報酬はここで確定する (§10.7)
    let tower = null;
    if (battle.tower) tower = RPG.tower.resolve(battle);

    // 闘技場の記録と報酬 (§17)。
    if (battle.arena) {
      const res = RPG.arena.finish(battle);
      if (res) {
        if (res.first) {
          toast(`${battle.arena.def.name} を${res.hard ? 'ハードで' : ''}初めて打ち倒した`);
        }
        if (res.best) toast(`最短記録を更新 — ${battle.totalRounds}ラウンド`);
        if (res.shards) {
          const item = RPG.data.items[RPG.arena.CAP_ITEM];
          toast(`${item.name} を手に入れた（所持 ${RPG.state.itemCount(RPG.arena.CAP_ITEM)} 個）`);
        }
      }
    }

    // クエストの初回クリア報酬。2回目以降は何も出ない (§10.3)
    let questLines = /** @type {string[]} */ ([]);
    if (battle.questId && battle.victory && !battle.ruleBroken) {
      const res = RPG.quest.complete(battle.questId);
      if (res.granted) questLines = res.lines;
      // 結果画面は払ったあとに描かれるので、isCleared を見ると「達成済み」と出てしまう。
      // 初回だったかどうかはここで控えて、画面はこちらを読む。
      battle.settled.firstClear = !!res.granted;
    }
    // 出撃先を問わない達成条件型は、どの戦闘の勝利でも判定する (§10.3-2)
    const challenges = RPG.quest.evaluateChallenges(battle);
    RPG.state.persist();

    const messages = [`${pay.gold.toLocaleString()} G を獲得`];
    if (pay.manual) messages.push(`手動ボーナス +${Math.round(pay.bonus * 100)}%`);
    const boxCount = Object.keys(pay.boxes).reduce((s, k) => s + pay.boxes[k], 0);
    if (boxCount > 0) messages.push(`宝箱 ${boxCount} 個`);
    if (levelUps.length) messages.push('レベルアップ: ' + levelUps.join('、'));
    toast(messages.join(' ／ '));
    // 初回クリア報酬は埋もれさせたくないので別のトーストで出す
    if (questLines.length) toast('初回クリア報酬: ' + questLines.join(' ／ '));
    for (const c of challenges) {
      toast(`${c.name} 達成 — ` + c.lines.join(' ／ '));
    }
    if (tower && tower.record && tower.rewards.length) {
      toast(`${tower.floor}階 到達報酬: ` + tower.rewards.join(' ／ '));
    }

    // 決まった相手を倒した印 (§20.4)。
    // 報酬を配り終えてから立てる。先に立てると、負けたときにも話が進む。
    if (RPG.battle.kindOf(battle) === 'map' && battle.mapFlag && battle.victory) {
      RPG.worldmap.setFlag(battle.mapFlag);
      RPG.state.persist();
    }
    battle.settled.boxCount = boxCount;
    refreshTopbar();
  }

  /**
   * 戦闘を閉じて元の画面へ戻る。報酬は settleBattle が払う（払い済みなら何もしない）。
   * @param {any} battle
   * @param {{silent?: boolean}} [opts] silent なら画面を移さない（「もう一度」など、呼び出し側が次の戦闘を始める）
   */
  function finishBattle(battle, opts) {
    opts = opts || {};
    settleBattle(battle);
    const boxCount = battle.settled ? battle.settled.boxCount : 0;

    // 種別の判定は RPG.battle.kindOf に一本化してある。
    // ここだけ生のフラグを見ていると、UI側の「もう一度」と食い違う。
    const backToMap = RPG.battle.kindOf(battle) === 'map';
    currentBattle = null;
    refreshTopbar();
    if (opts.silent) return;   // 「もう一度」からは呼び出し側が次の戦闘を始める

    // マップから入った戦闘はマップへ返す (§20)。
    // 拠点へ吐き出すと、歩いていた場所へ戻る手間が毎回かかる。
    if (backToMap) { showMap(); return; }

    // 来た場所へ戻す。種類の判定は RPG.battle.kindOf に一本化してある
    // （UI 側の「もう一度」と食い違わないようにするため）。
    const TAB_FOR = { tower: 'tower', arena: 'arena', quest: 'quest' };
    const back = TAB_FOR[RPG.battle.kindOf(battle)];
    if (back) RPG.ui.base.activeTab = back;
    else if (boxCount > 0) RPG.ui.base.activeTab = 'identify';
    showBase();
  }

  /**
   * @param {string} message
   */
  function toast(message) {
    const el = h('div.toast', { text: message });
    $('#toast-root').appendChild(el);
    setTimeout(() => el.classList.add('is-out'), 3200);
    setTimeout(() => el.remove(), 3800);
  }

  RPG.app = {
    boot, showBase, startBattle, startQuest, startTowerFloor, startArena, settleBattle, finishBattle,
    showMap, startStoryBattle, showStory, leaveStory, playPendingScene, replayScene,
    toast, refreshTopbar, showNameDialog, showDataDialog,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.RPG || (window.RPG = { data: {}, plugins: {} }));
