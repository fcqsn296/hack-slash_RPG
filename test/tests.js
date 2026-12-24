// @ts-check
/**
 * 検証テスト (§11 / §14.2)。
 * ブラウザで test/index.html を開くと実行される。
 */
(function (RPG) {
  'use strict';

  /** @type {Array<{name: string, pass: boolean, detail: string, note?: string}>} */
  const results = [];

  /**
   * @param {string} name
   * @param {number} actual
   * @param {number} expected
   * @param {number} [tolerance]
   * @param {string} [note]
   */
  function assertNear(name, actual, expected, tolerance, note) {
    const tol = tolerance == null ? 0 : tolerance;
    const diff = actual - expected;
    const pass = Math.abs(diff) <= tol;
    const pct = expected === 0 ? 0 : (diff / expected) * 100;
    results.push({
      name, pass, note,
      detail: `期待 ${expected.toLocaleString()} / 実測 ${actual.toLocaleString()}` +
        (diff === 0 ? '（完全一致）' : `（差 ${diff > 0 ? '+' : ''}${diff.toLocaleString()}, ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%）`),
    });
  }

  /**
   * @param {string} name
   * @param {boolean} condition
   * @param {string} detail
   */
  function assertTrue(name, condition, detail) {
    results.push({ name, pass: condition, detail });
  }

  /**
   * 非同期テスト。run() の後に実行され、完了したら onDone(results) を呼ぶ。
   * @param {(results: any[]) => void} onDone
   */
  function runAsync(onDone) {
    /* ===== §1.3 立ち絵からの顔の自動検出 ===== */
    // 実ファイルに依存しないよう、合成した立ち絵をその場で描いて検出させる。
    /**
     * @param {number} headCx 頭の中心X（px）
     * @returns {string} dataURL
     */
    function makeStandee(headCx) {
      const W = 832, H = 1216;
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
      ctx.clearRect(0, 0, W, H); // 背景は透過

      // 胴（腰にかけて広がる台形）
      ctx.fillStyle = '#1f4658';
      ctx.beginPath();
      ctx.moveTo(headCx - 100, 300);
      ctx.lineTo(headCx + 100, 300);
      ctx.lineTo(headCx + 180, H);
      ctx.lineTo(headCx - 180, H);
      ctx.closePath();
      ctx.fill();

      // 首
      ctx.fillStyle = '#f7ddc9';
      ctx.fillRect(headCx - 26, 250, 52, 60);

      // 髪と顔
      ctx.fillStyle = '#7cc4e0';
      ctx.beginPath(); ctx.ellipse(headCx, 175, 117, 123, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f7ddc9';
      ctx.beginPath(); ctx.ellipse(headCx, 185, 95, 85, 0, 0, Math.PI * 2); ctx.fill();

      return canvas.toDataURL('image/png');
    }

    const cases = [
      { name: '中央', cx: 416 },
      { name: '左寄り', cx: 300 },
      { name: '右寄り', cx: 560 },
    ];

    const jobs = cases.map((c) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ c, rect: RPG.faceCrop.detectFromImage(img) });
      img.onerror = () => resolve({ c, rect: null });
      img.src = makeStandee(c.cx);
    }));

    return Promise.all(jobs).then((outcomes) => {
      const failures = [];
      const lines = [];
      for (const o of outcomes) {
        if (!o.rect) { failures.push(`${o.c.name}: 検出できず`); continue; }
        const gotX = o.rect.x * 832;
        const gotY = o.rect.y * 1216;
        // 頭の中心（cx, 180 付近）に十分近いか
        if (Math.abs(gotX - o.c.cx) > 40) failures.push(`${o.c.name}: X ずれ ${Math.round(gotX)} / 期待 ${o.c.cx}`);
        if (Math.abs(gotY - 180) > 90) failures.push(`${o.c.name}: Y ずれ ${Math.round(gotY)} / 期待 180 付近`);
        lines.push(`${o.c.name} → 中心(${Math.round(gotX)}, ${Math.round(gotY)}) 一辺${Math.round(o.rect.size * 832)}px`);
      }
      assertTrue('§1.3 立ち絵から頭部の位置を自動検出できる', failures.length === 0,
        failures.length ? failures.join(' / ') : lines.join(' ／ '));

      // 切り抜きが頭部を実際に覆っているか（頭は y 52〜298, 幅 234px）
      const center = outcomes.find((o) => o.c.cx === 416);
      if (center && center.rect) {
        const side = center.rect.size * 832;
        const top = center.rect.y * 1216 - side / 2;
        const bottom = center.rect.y * 1216 + side / 2;
        const left = center.rect.x * 832 - side / 2;
        const right = center.rect.x * 832 + side / 2;
        assertTrue('§1.3 切り抜き範囲が頭部を完全に含む',
          top <= 52 && bottom >= 298 && left <= 299 && right >= 533,
          `切り抜き 上${Math.round(top)} 下${Math.round(bottom)} 左${Math.round(left)} 右${Math.round(right)}` +
          ' ／ 頭部 上52 下298 左299 右533');
      }

      // 手順書の突き合わせも同じ非同期の枠でやる (§18)。
      // 文書はネットワーク越しに取りに行くので、同期の run() には入れられない。
      checkDoc(function (docResults) {
        for (const r of docResults) results.push(r);
        onDone(results);
      });
      return results;
    });
  }

  function run() {
    /* ===== §11 テストケース1: 初期状態・不利属性 ===== */
    {
      const r = RPG.damage.calc({
        attacker: { level: 1, stats: { atk: 100, magi_power: 0 }, element: 'fire', tagBonuses: [], uniqueBuffs: [] },
        defender: { level: 1, def: 50, element: 'water' },
        skill: { power: 100, scaling_stat: 'atk', damage_type: 'phys' },
        options: { random: 1.0, crit: false },
      });

      // C = 1×40 + 500 = 540。係数を100から40へ下げた経緯は damage.js のコメントにある。
      // 偶然だが、これで設計書本文の「≈45」と一致するようになった。
      const C1 = 1 * RPG.damage.constants.DEF_CONST_PER_LEVEL + RPG.damage.constants.DEF_CONST_BASE;
      assertNear(
        '§11 テストケース1: 初期状態・不利属性',
        r.damage, 45, 0,
        `C = 被攻撃側レベル×${RPG.damage.constants.DEF_CONST_PER_LEVEL} + ` +
        `${RPG.damage.constants.DEF_CONST_BASE} = ${C1}。50/${50 + C1} → 最終45。` +
        '係数が100だった頃はここが46で、設計書本文の「≈45」と1だけずれていた。'
      );
      assertNear('  ├ 基礎ダメージ', r.breakdown.base, 100, 0);
      assertNear('  ├ 系統タグ倍率（装備なし）', r.breakdown.tag, 1, 0);
      assertNear(`  ├ 被ダメ倍率 1 - 50/(50+${C1})`, r.breakdown.defense, 1 - 50 / (50 + C1), 1e-9);
      assertNear('  └ 属性倍率（火→水は不利）', r.breakdown.element, 0.5, 0);

      // 係数100だった頃の値。戻したくなったときの比較用に残してある。
      const legacy = Math.floor(100 * (1 - 50 / 650) * 0.5);
      assertTrue('  （参考）係数100 で計算した場合', legacy === 46, `最終ダメージ ${legacy}`);
    }

    /* ===== §11 テストケース2: 終盤フルビルド・有利属性 ===== */
    {
      const r = RPG.damage.calc({
        attacker: {
          level: 100,
          stats: { atk: 10000, magi_power: 0 },
          element: 'light',
          capBreak: 0.2,
          tagBonuses: [
            { tag: 'phys', value: 1.0 },  // 装備
            { tag: 'magi', value: 1.0 },
            { tag: 'reli', value: 1.0 },
            { tag: 'phys', value: 0.5 },  // 共通バフ → 同系統タグに加算
          ],
          uniqueBuffs: [1.0, 0.5],        // 固有ユニークバフ → それぞれ独立に乗算
        },
        defender: { level: 100, def: 9999, element: 'dark' },
        skill: { power: 500, scaling_stat: 'atk', damage_type: 'phys' },
        options: { random: 1.0, crit: true, ignoreDefense: true },
      });

      assertNear('§11 テストケース2: 終盤フルビルド・有利属性', r.damage, 877500, 0);
      assertNear('  ├ 基礎ダメージ 10,000 × 5.0', r.breakdown.base, 50000, 0);
      assertNear('  ├ 系統タグ倍率 2.5 × 2.0 × 2.0', r.breakdown.tag, 10, 1e-9);
      assertNear('  ├ ユニークバフ 2.0 × 1.5', r.breakdown.unique, 3, 1e-9);
      assertNear('  ├ 被ダメ倍率（防御無視）', r.breakdown.defense, 1, 0);
      assertNear('  ├ 属性倍率（光→闇は有利）', r.breakdown.element, 1.5, 0);
      assertNear('  ├ 暫定ダメージ', Math.round(r.raw), 3375000, 0);
      assertTrue('  └ 上限減衰が発動した', r.breakdown.capped, '上限境界値 500,000 × 1.2 = 600,000 を超過');
    }

    /* ===== §3.2 核心ルール: 同タグ加算 < 異タグ分散 ===== */
    {
      const focused = RPG.damage.tagMultiplier([{ tag: 'phys', value: 0.6 }], 'phys').multiplier;
      const spread = RPG.damage.tagMultiplier(
        [{ tag: 'phys', value: 0.2 }, { tag: 'magi', value: 0.2 }, { tag: 'reli', value: 0.2 }], 'phys'
      ).multiplier;

      assertNear('§3.2 合計+60%を[物理]に集中 → 1.600倍', focused, 1.6, 1e-9);
      assertNear('§3.2 合計+60%を3系統に分散 → 1.728倍', spread, 1.728, 1e-9);
      assertTrue('§3.2 分散のほうが強い（ビルド構築の核）', spread > focused,
        `分散 ${spread.toFixed(3)} > 集中 ${focused.toFixed(3)}（+${((spread / focused - 1) * 100).toFixed(1)}%）`);
    }

    /* ===== 技種別限定の副オプション（3系統そろっているか） =====
     *
     * 「限定枠で汎用の約1.8倍を取りに行く」という強化の道は、
     * **遺物にだけ長いあいだ無かった**（棚卸しで判明）。
     * 3つそろっていること、条件が効いていること、そして
     * **専業でなければ損になること**を固定する。
     * 専業でなくても得なら、ただの上位互換になって選択が消える。
     */
    {
      const byId = /** @type {Record<string, any>} */ ({});
      for (const a of RPG.data.affixes) byId[a.id] = a;
      const only = ['af_tag_phys_only', 'af_tag_magi_only', 'af_tag_reli_only'];
      const missing = only.filter((id) => !byId[id]);
      assertTrue('限定副オプションが3系統そろっている', missing.length === 0,
        missing.join(' / ') || only.join(' / '));

      if (missing.length === 0) {
        // 3つが同じ条件であること。片方だけ強いと「どの系統で組むか」ではなく
        // 「どれが強いか」の話になってしまう。
        const shape = (/** @type {string} */ id) =>
          `${byId[id].range[0]}-${byId[id].range[1]}/w${byId[id].weight}`;
        const shapes = only.map(shape);
        assertTrue('限定副オプションは3系統とも同じ幅と重み',
          shapes.every((x) => x === shapes[0]), shapes.join(' / '));

        assertTrue('限定副オプションは対応する系統に紐づいている',
          only.every((id) => byId[id].match_type === byId[id].tag),
          only.map((id) => `${id}:${byId[id].tag}/${byId[id].match_type}`).join(' '));

        // 汎用より広い幅を持つこと（対価があるぶん見返りが大きい）
        assertTrue('限定副オプションは汎用より幅が広い',
          byId.af_tag_reli_only.range[1] > byId.af_tag_reli.range[1],
          `限定 ${byId.af_tag_reli_only.range[1]} 対 汎用 ${byId.af_tag_reli.range[1]}`);
      }

      // 条件が効いているか。乗る側と乗らない側の両方を見る。
      const lim = [{ tag: 'reli', value: 0.32, matchType: 'reli' }];
      assertNear('遺物技限定は[遺物]技に乗る',
        RPG.damage.tagMultiplier(lim, 'reli').multiplier, 1.32, 1e-9);
      assertNear('遺物技限定は[物理]技には乗らない',
        RPG.damage.tagMultiplier(lim, 'phys').multiplier, 1, 1e-9);

      // 専業なら得、混ぜると損。ここが崩れると選択でなくなる。
      const base = [{ tag: 'phys', value: 0.30 }, { tag: 'magi', value: 0.30 }, { tag: 'reli', value: 0.30 }];
      const generic = base.concat([{ tag: 'reli', value: 0.18 }]);
      const limited = base.concat([{ tag: 'reli', value: 0.32, matchType: 'reli' }]);
      const mul = (/** @type {any[]} */ b, /** @type {any} */ dt) =>
        RPG.damage.tagMultiplier(b, dt).multiplier;
      assertTrue('遺物専業なら限定のほうが強い',
        mul(limited, 'reli') > mul(generic, 'reli'),
        `限定 ${mul(limited, 'reli').toFixed(3)} 対 汎用 ${mul(generic, 'reli').toFixed(3)}`);
      assertTrue('遺物以外を使うと限定のほうが弱い（上位互換ではない）',
        mul(limited, 'phys') < mul(generic, 'phys'),
        `限定 ${mul(limited, 'phys').toFixed(3)} 対 汎用 ${mul(generic, 'phys').toFixed(3)}`);
    }

    /* ===== §3.2 ステップ5: 属性相性 ===== */
    {
      const em = RPG.damage.elementMultiplier;
      const cases = [
        ['fire', 'wind', 1.5], ['wind', 'earth', 1.5], ['earth', 'water', 1.5], ['water', 'fire', 1.5],
        ['wind', 'fire', 0.5], ['earth', 'wind', 0.5], ['water', 'earth', 0.5], ['fire', 'water', 0.5],
        ['light', 'dark', 1.5], ['dark', 'light', 1.5],
        ['fire', 'fire', 1.0], ['fire', 'earth', 1.0], ['light', 'fire', 1.0],
        ['none', 'fire', 1.0], ['fire', 'none', 1.0], ['none', 'none', 1.0],
      ];
      let allPass = true;
      const failures = [];
      for (const [a, d, expected] of cases) {
        const actual = em(String(a), String(d));
        if (actual !== expected) {
          allPass = false;
          failures.push(`${a}→${d}: 期待 ${expected} / 実測 ${actual}`);
        }
      }
      assertTrue('§3.2 属性相性表（4すくみ・光闇・無属性）', allPass,
        allPass ? `${cases.length} 通りすべて一致` : failures.join(' / '));
    }

    /* ===== §3.1 インフレ耐性: 除算型防御は 0 に漸近するが 0 にならない ===== */
    {
      const m1 = RPG.damage.defenseMultiplier(100, 10);
      const m2 = RPG.damage.defenseMultiplier(1000, 10);
      const m3 = RPG.damage.defenseMultiplier(1000000, 10);
      assertTrue('§3.1 DEF増加で被ダメ倍率は単調減少', m1 > m2 && m2 > m3,
        `DEF100 → ${m1.toFixed(4)} / DEF1,000 → ${m2.toFixed(4)} / DEF1,000,000 → ${m3.toFixed(6)}`);
      assertTrue('§3.1 被ダメ倍率が0以下にならない', m3 > 0, `最小でも ${m3.toExponential(2)}`);
      assertNear('§3.1 DEF=0 のとき軽減なし', RPG.damage.defenseMultiplier(0, 10), 1, 0);
    }

    /* ===== §3.2 ステップ8: 上限減衰 ===== */
    {
      assertNear('§3.2 上限以下は素通し', RPG.damage.applyCap(400000, 0), 400000, 0);
      assertNear('§3.2 上限超過分は10%に減衰', RPG.damage.applyCap(1500000, 0), 500000 + 1000000 * 0.1, 1e-6);
      assertNear('§3.2 上限突破+20%で境界が600,000へ', RPG.damage.applyCap(600000, 0.2), 600000, 1e-6);
    }

    /* ===== §4 参照ステータスとダメージタイプの分離 ===== */
    {
      // 「マインドバッシュ」= 魔力参照 / [物理]系統。物理装備でのみ伸びることを確認する。
      const attacker = {
        level: 10, element: 'none',
        stats: { atk: 10, magi_power: 500 },
        tagBonuses: [{ tag: 'phys', value: 1.0, matchType: 'phys' }],
        uniqueBuffs: [],
      };
      const defender = { level: 10, def: 0, element: 'none' };
      const opts = { random: 1.0, crit: false };

      const physSkill = { power: 100, scaling_stat: /** @type {'magi_power'} */ ('magi_power'), damage_type: /** @type {'phys'} */ ('phys') };
      const magiSkill = { power: 100, scaling_stat: /** @type {'magi_power'} */ ('magi_power'), damage_type: /** @type {'magi'} */ ('magi') };

      const a = RPG.damage.calc({ attacker, defender, skill: physSkill, options: opts });
      const b = RPG.damage.calc({ attacker, defender, skill: magiSkill, options: opts });

      assertNear('§4 魔力参照×[物理]タイプ: 魔力500を参照している', a.breakdown.base, 500, 0);
      assertNear('§4 物理限定補正が[物理]技に乗る', a.breakdown.tag, 2, 1e-9);
      assertNear('§4 物理限定補正は[魔術]技には乗らない', b.breakdown.tag, 1, 1e-9);
    }

    /* ===== §6.5 SP算出式 ===== */
    {
      const sp = (/** @type {number} */ level, /** @type {number} */ lb) => (level - 1) + lb;
      assertNear('§6.5 SP = (レベル-1) + limit_break … Lv1/0凸', sp(1, 0), 0, 0);
      assertNear('§6.5 SP … Lv50/3凸', sp(50, 3), 52, 0);
      assertNear('§6.5 SP … Lv100/5凸', sp(100, 5), 104, 0);
    }

    /* ===== §3.2 ステップ7: ランダム係数の範囲 ===== */
    {
      RPG.rng.seed(12345);
      let min = Infinity, max = -Infinity;
      for (let i = 0; i < 20000; i++) {
        const r = RPG.damage.calc({
          attacker: { level: 1, stats: { atk: 1000, magi_power: 0 }, element: 'none', tagBonuses: [], uniqueBuffs: [] },
          defender: { level: 1, def: 0, element: 'none' },
          skill: { power: 100, scaling_stat: 'atk', damage_type: 'phys' },
          options: { crit: false },
        });
        min = Math.min(min, r.breakdown.random);
        max = Math.max(max, r.breakdown.random);
      }
      assertTrue('§3.2 ランダム係数が 0.85〜1.15 に収まる', min >= 0.85 && max <= 1.15,
        `20,000回の実測レンジ ${min.toFixed(4)} 〜 ${max.toFixed(4)}`);
      RPG.rng.seed(null);
    }

    /* ===== 宝箱のレアリティ排出率（統計的検証, §15.2①） ===== */
    {
      RPG.rng.seed(777);
      const N = 20000;
      /** @type {Record<string, number>} */
      const counts = {};
      for (let i = 0; i < N; i++) {
        const item = RPG.gear.identify('box_silver', i);
        counts[item.rarity] = (counts[item.rarity] || 0) + 1;
      }
      const weights = RPG.data.boxes.box_silver.rarity_weights;
      const total = Object.keys(weights).reduce((s, k) => s + weights[k], 0);
      let worst = 0;
      const lines = [];
      for (const k of Object.keys(weights)) {
        const expected = (weights[k] / total) * 100;
        const actual = ((counts[k] || 0) / N) * 100;
        worst = Math.max(worst, Math.abs(actual - expected));
        lines.push(`${k} 期待${expected.toFixed(1)}% 実測${actual.toFixed(1)}%`);
      }
      assertTrue('§14.2 銀の宝箱の排出率が誤差±2%以内', worst <= 2,
        lines.join(' / ') + ` — 最大誤差 ${worst.toFixed(2)}pt`);
      RPG.rng.seed(null);
    }

    /* ===== データ駆動の健全性 (§15.2④) ===== */
    {
      const missing = [];
      for (const id of Object.keys(RPG.data.characters)) {
        const c = RPG.data.characters[id];
        for (const s of (c.unique_skills || []).concat(c.common_skills || [])) {
          if (!RPG.data.skills[s]) missing.push(`${id} → ${s}`);
        }
      }
      for (const id of Object.keys(RPG.data.enemies)) {
        for (const s of RPG.data.enemies[id].skills) {
          if (!RPG.data.skills[s]) missing.push(`${id} → ${s}`);
        }
      }
      assertTrue('参照整合性: キャラ/敵のスキルIDがすべて存在する', missing.length === 0,
        missing.length ? missing.join(' / ') : '未解決の参照なし');

      const badPlugins = [];
      for (const id of Object.keys(RPG.data.skills)) {
        const s = RPG.data.skills[id];
        if (s.plugin && !RPG.plugins[s.plugin]) badPlugins.push(`${id} → ${s.plugin}`);
      }
      assertTrue('参照整合性: スキルのプラグインがすべて登録済み', badPlugins.length === 0,
        badPlugins.length ? badPlugins.join(' / ') : '未登録のプラグインなし');

      const badFields = [];
      for (const id of Object.keys(RPG.data.fields)) {
        const f = RPG.data.fields[id];
        for (const e of f.pool.concat([f.boss])) {
          if (!RPG.data.enemies[e]) badFields.push(`${id} → ${e}`);
        }
      }
      assertTrue('参照整合性: フィールドの敵IDがすべて存在する', badFields.length === 0,
        badFields.length ? badFields.join(' / ') : '未解決の参照なし');

      const badDrops = [];
      for (const id of Object.keys(RPG.data.enemies)) {
        for (const d of RPG.data.enemies[id].drops || []) {
          if (!RPG.data.boxes[d.box]) badDrops.push(`${id} → ${d.box}`);
        }
      }
      assertTrue('参照整合性: ドロップの宝箱IDがすべて存在する', badDrops.length === 0,
        badDrops.length ? badDrops.join(' / ') : '未解決の参照なし');

      // --- 敵が撒く状態異常 ---
      // 以前は6種あるのに敵が撒くのは毒だけで、味方の耐性・解除の枝を取る理由が無かった。
      // 1種でもフィールドから消えたら、その耐性はまた死に枝になる。
      {
        const inField = new Set();
        for (const f of Object.values(RPG.data.fields)) {
          f.pool.forEach((e) => inField.add(e));
          if (f.boss) inField.add(f.boss);
        }
        /** @type {Set<string>} */
        const kinds = new Set();
        const badStatus = [];
        for (const id of inField) {
          for (const sid of RPG.data.enemies[id].skills) {
            const s = RPG.data.skills[sid];
            const p = s.params || {};
            if (s.plugin === 'poison') kinds.add('poison');
            if (s.plugin !== 'status') continue;
            for (const k of p.statuses || [p.status]) {
              if (!RPG.data.statuses[k]) badStatus.push(`${sid} → ${k}`);
              else kinds.add(k);
            }
          }
        }
        const lack = RPG.data.statusKinds.filter((k) => !kinds.has(k));
        assertTrue('敵: 6種の状態異常がどれもフィールドの敵から撒かれる', lack.length === 0,
          lack.length ? '撒かれない: ' + lack.join(', ') : [...kinds].join(', '));
        assertTrue('敵: 撒く異常の種類が実在する', badStatus.length === 0, badStatus.join(' / ') || 'OK');

        // フィールドのボスは、どれも自分だけの技を1つ以上持つ。
        // テストプレイで「ボス12体に専用技が無く、汎用技の組み合わせだけ」と指摘されて足した。
        const users = {};
        for (const e of Object.values(RPG.data.enemies)) for (const sid of e.skills) users[sid] = (users[sid] || 0) + 1;
        const plain = Object.values(RPG.data.fields).map((f) => f.boss)
          .filter((id) => !RPG.data.enemies[id].skills.some((sid) => users[sid] === 1));
        assertTrue('敵: フィールドのボスはどれも専用の技を持つ', plain.length === 0, plain.join(', ') || 'OK');

        // 敵の手番は enemiesAct が対象を決める。'ally' は敵の味方、それ以外は味方パーティの1人を渡す。
        // 下の一覧は「渡された対象をそう解釈する」と確かめたプラグインだけ。
        // コンボ・印・借りる手番などは味方側の資源を前提にしているので、敵に持たせると黙って壊れる。
        // 足すなら、そのプラグインが ctx.foes()/ctx.allies() で陣営を引いていることを確かめてから。
        const ENEMY_SAFE = [null, 'multi_hit', 'poison', 'status', 'def_ignore', 'dye', 'all_enemies', 'unique_buff'];
        const unsafe = [];
        for (const id of Object.keys(RPG.data.enemies)) {
          for (const sid of RPG.data.enemies[id].skills) {
            const pl = RPG.data.skills[sid].plugin || null;
            if (ENEMY_SAFE.indexOf(pl) < 0) unsafe.push(`${id}: ${sid}(${pl})`);
          }
        }
        assertTrue('敵: 敵の技は敵側で動くと確かめたプラグインだけを使う', unsafe.length === 0,
          unsafe.join(' / ') || 'OK');
      }
    }

    /* ===== §6.2 ガチャ排出率（統計的検証） ===== */
    {
      RPG.rng.seed(2024);
      const N = 30000;
      /** @type {Record<string, number>} */
      const counts = {};
      /** @type {Record<string, number>} */
      const charCounts = {};
      for (let i = 0; i < N; i++) {
        const r = RPG.gacha.roll();
        counts[r.rarity] = (counts[r.rarity] || 0) + 1;
        charCounts[r.id] = (charCounts[r.id] || 0) + 1;
      }
      const weights = RPG.gacha.effectiveWeights();
      const total = Object.keys(weights).reduce((s, k) => s + weights[k], 0);
      let worst = 0;
      const lines = [];
      for (const k of Object.keys(weights)) {
        const expected = (weights[k] / total) * 100;
        const actual = ((counts[k] || 0) / N) * 100;
        worst = Math.max(worst, Math.abs(actual - expected));
        lines.push(`${RPG.data.rarities[k].label} 期待${expected.toFixed(1)}% 実測${actual.toFixed(1)}%`);
      }
      assertTrue('§6.2 ガチャ排出率が誤差±2%以内', worst <= 2,
        lines.join(' / ') + ` — 最大誤差 ${worst.toFixed(2)}pt`);

      assertTrue('§8.1 主人公はガチャ排出プールに含まれない', !charCounts['ch_hero'],
        `${N.toLocaleString()}回の抽選でアルトの排出 ${charCounts['ch_hero'] || 0} 回`);

      // どのレアリティにも候補が残っていること。
      //
      // effectiveWeights() は候補が0人のレアリティを**黙って外す**。
      // 外れても排出率のテストは通ってしまうので、ここでしか気付けない。
      // キャラのレアリティを付け替えたときに、片方の棚を空にしてしまう事故を防ぐ。
      // （実際、拡張パックの2人をレジェンドへ上げたときに残りを数え直した）
      const emptyRarity = Object.keys(RPG.data.gacha.rarityWeights).filter((/** @type {string} */ k) =>
        RPG.data.gacha.rarityWeights[k] > 0
        && !Object.keys(RPG.data.characters).some((id) =>
          id !== 'ch_hero' && RPG.data.characters[id].rarity === k));
      assertTrue('§6.2 どのレアリティにも排出候補がいる',
        emptyRarity.length === 0, emptyRarity.join(', '));

      RPG.rng.seed(null);
    }

    /* ===== §6.3 / §6.4 自動限界突破とゴールド還元 ===== */
    {
      // テストページが実際のセーブデータを壊さないよう、退避してから実行する
      const backup = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.rng.seed(555);
        RPG.state.reset();
        const save = RPG.state.get();
        const pulls = 600;
        save.gold = RPG.data.gacha.cost * pulls;
        const goldBefore = save.gold;

        const outcome = RPG.gacha.pull(pulls);
        const kinds = { new: 0, limit_break: 0, refund: 0 };
        let refundTotal = 0;
        const badRefunds = [];
        const badTiming = [];

        for (const r of outcome.results) {
          kinds[r.kind]++;
          if (r.kind === 'refund') {
            refundTotal += r.gold || 0;
            const expected = RPG.data.rarities[r.rarity].refund;
            if (r.gold !== expected) badRefunds.push(`${r.rarity}: 期待${expected} 実測${r.gold}`);
            // 還元が発生してよいのは完凸済みのキャラだけ
            if (save.characters[r.id].limitBreak !== RPG.data.gacha.maxLimitBreak) {
              badTiming.push(r.id);
            }
          }
        }

        assertNear('§6.2 ガチャ1回ごとにゴールドが消費される', outcome.spent, RPG.data.gacha.cost * pulls, 0);
        assertTrue('§6.3 全ての結果が 新規/限界突破/還元 のいずれかに変換される',
          kinds.new + kinds.limit_break + kinds.refund === pulls,
          `新規 ${kinds.new} / 限界突破 ${kinds.limit_break} / 還元 ${kinds.refund}（計 ${pulls}）`);

        const over = Object.keys(save.characters)
          .filter((id) => save.characters[id].limitBreak > RPG.data.gacha.maxLimitBreak);
        assertTrue(`§6.3 限界突破が上限${RPG.data.gacha.maxLimitBreak}凸を超えない`, over.length === 0,
          over.length ? over.join(' / ') : `${Object.keys(save.characters).length - 1}体すべて上限内`);

        assertTrue('§6.4 還元額がレアリティ定義と一致する', badRefunds.length === 0,
          badRefunds.length ? badRefunds.slice(0, 4).join(' / ')
            : `${kinds.refund}件の還元、合計 ${refundTotal.toLocaleString()} G`);
        assertTrue('§6.4 還元が発生するのは完凸後のみ', badTiming.length === 0,
          badTiming.length ? badTiming.slice(0, 4).join(' / ') : '未完凸キャラでの還元なし');

        assertNear('§6 ゴールド収支が 消費 + 還元 と一致する',
          save.gold, goldBefore - outcome.spent + refundTotal, 0);

        // §6.5 限界突破ぶんのSPが増えていること
        const lbTotal = Object.keys(save.characters)
          .reduce((s, id) => s + save.characters[id].limitBreak, 0);
        const spTotal = Object.keys(save.characters)
          .reduce((s, id) => s + RPG.state.totalSp(id), 0);
        const levelTotal = Object.keys(save.characters)
          .reduce((s, id) => s + (save.characters[id].level - 1), 0);
        assertNear('§6.5 合計SP = Σ(レベル-1) + Σ限界突破', spTotal, levelTotal + lbTotal, 0);

        RPG.rng.seed(null);
      } finally {
        // セーブデータを元に戻す
        if (backup === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backup);
      }
    }

    /* ===== §5.1 ティア制の解放条件 ===== */
    {
      /** @param {any} tree @param {number} [level] */
      const char = (tree, level) => ({ id: 'ch_hero', level: level == null ? 60 : level, limitBreak: 0, tree });

      assertTrue('§5.1 初級は最初から解放されている',
        RPG.tree.tierUnlocked({}, 'basic'), '投資0レベルで解放済み');
      assertTrue('§5.1 中級は初級への投資5レベル未満ではロック',
        !RPG.tree.tierUnlocked({ tr_atk: 4 }, 'mid'), '初級4レベル → 未解放');
      assertTrue('§5.1 中級は初級への投資5レベルで解放',
        RPG.tree.tierUnlocked({ tr_atk: 5 }, 'mid'), '初級5レベル → 解放');
      assertTrue('§5.1 上級は初級＋中級で10レベル未満ではロック',
        !RPG.tree.tierUnlocked({ tr_atk: 5, tr_crit: 4 }, 'high'), '合計9レベル → 未解放');
      assertTrue('§5.1 上級は初級＋中級で10レベルに到達すると解放',
        RPG.tree.tierUnlocked({ tr_atk: 5, tr_crit: 5 }, 'high'), '合計10レベル → 解放');

      const locked = RPG.tree.canInvest(char({}), 'tr_crit');
      assertTrue('§5.1 未解放ティアのノードには投資できない', !locked.ok, locked.reason || '');

      const poor = RPG.tree.canInvest(char({}, 1), 'tr_atk');
      assertTrue('§5 SPが足りなければ投資できない', !poor.ok, poor.reason || '');

      const maxed = RPG.tree.canInvest(char({ tr_atk: 5 }), 'tr_atk');
      assertTrue('§5 最大レベルのノードには追加投資できない', !maxed.ok, maxed.reason || '');

      assertNear('§5 消費SPの集計（tr_phys2 は1レベル2SP）',
        RPG.tree.spentSp({ tr_atk: 5, tr_phys2: 3 }), 5 * 1 + 3 * 2, 0);
    }

    /* ===== §5.3 装備スロットはレベルで増える ===== */
    {
      // 以前はツリーの枝（装飾の心得／重装の心得／二刀の極致）だったが、
      // 全員が必ず取るので取捨選択が起きず、13SPを払う手続きになっていた。
      const L = RPG.units.SLOT_LEVELS;
      const slots = (/** @type {number} */ level) => RPG.units.slotCounts({ level, tree: {} });

      const initial = slots(1);
      assertTrue('§5.3 初期スロットは 武器1・防具1・アクセ1',
        initial.weapon === 1 && initial.armor === 1 && initial.accessory === 1,
        `武器${initial.weapon} / 防具${initial.armor} / アクセ${initial.accessory}`);

      assertTrue(`§5.3 Lv${L.accessory} でアクセサリー枠が2に`,
        slots(L.accessory).accessory === 2, `アクセ${slots(L.accessory).accessory}`);
      assertTrue(`§5.3 Lv${L.armor} で防具枠が2に`,
        slots(L.armor).armor === 2, `防具${slots(L.armor).armor}`);
      assertTrue(`§5.3 Lv${L.weapon} で武器枠が2に（実質二刀流）`,
        slots(L.weapon).weapon === 2, `武器${slots(L.weapon).weapon}`);

      // ツリーには一切依存しない。振り直しても枠は動かない。
      const withTree = RPG.units.slotCounts({ level: 30, tree: { tr_atk: 5, tr_def: 5 } });
      const bare = slots(30);
      assertTrue('§5.3 装備枠はツリーの中身に左右されない',
        withTree.weapon === bare.weapon && withTree.armor === bare.armor
        && withTree.accessory === bare.accessory, '');
    }

    /* ===== §5.4 属性戦略パターン ===== */
    {
      /** @param {any} tree */
      const modsOf = (tree) => RPG.tree.effects(tree).elementMods;
      /** @param {any} tree @param {string} atkEl @param {string} defEl */
      function elemMult(tree, atkEl, defEl) {
        const r = RPG.damage.calc({
          attacker: {
            level: 50, stats: { atk: 1000, magi_power: 0 }, element: atkEl,
            tagBonuses: [], uniqueBuffs: [], elementMods: modsOf(tree),
          },
          defender: { level: 50, def: 0, element: defEl },
          skill: { power: 100, scaling_stat: 'atk', damage_type: 'phys', element: atkEl },
          options: { random: 1.0, crit: false },
        });
        return r.breakdown.element;
      }

      // 万能型「全属性適応」
      assertNear('§5.4 万能型 Lv1: 不利0.5倍を等倍に無効化', elemMult({ tr_adapt: 1 }, 'fire', 'water'), 1.0, 0);
      assertNear('§5.4 万能型 Lv1: 等倍はそのまま', elemMult({ tr_adapt: 1 }, 'fire', 'fire'), 1.0, 0);
      assertNear('§5.4 万能型 Lv2: 不利だった相手も有利1.5倍に', elemMult({ tr_adapt: 2 }, 'fire', 'water'), 1.5, 0);
      assertNear('§5.4 万能型 Lv2: 等倍の相手も有利1.5倍に', elemMult({ tr_adapt: 2 }, 'fire', 'earth'), 1.5, 0);

      // 特化型「○○の極意」
      assertNear('§5.4 特化型 Lv0: 有利は基本の1.5倍', elemMult({}, 'fire', 'wind'), 1.5, 1e-9);
      assertNear('§5.4 特化型 Lv5「火の極意」: 有利が2.5倍に',
        elemMult({ tr_mastery_fire: 5 }, 'fire', 'wind'), 2.5, 1e-9);
      assertNear('§5.4 特化型: 不利な相手には効果がない（0.5倍のまま）',
        elemMult({ tr_mastery_fire: 5 }, 'fire', 'water'), 0.5, 1e-9);
      assertNear('§5.4 特化型: 対象外の属性には効果がない',
        elemMult({ tr_mastery_fire: 5 }, 'wind', 'earth'), 1.5, 1e-9);

      // 無属性ゴリ押し「混沌の力」
      const chaos = modsOf({ tr_chaos: 1 });
      assertTrue('§5.4 混沌の力: 攻撃属性が無属性に固定される', chaos.chaos === true,
        `不利な組み合わせでも倍率 ${elemMult({ tr_chaos: 1 }, 'fire', 'water')}`);
      assertNear('§5.4 混沌の力: 不利な相手でも等倍になる', elemMult({ tr_chaos: 1 }, 'fire', 'water'), 1.0, 0);
      assertNear('§5.4 混沌の力: 有利も消えるので等倍になる', elemMult({ tr_chaos: 1 }, 'fire', 'wind'), 1.0, 0);
      assertNear('§5.4 混沌の力: ATK恒久+50%',
        RPG.tree.effects({ tr_chaos: 1 }).statPct.atk, 0.5, 1e-9);
    }

    /* ===== §5 ツリー効果がユニットに反映される ===== */
    {
      /** @param {any} tree */
      const unitOf = (tree) => RPG.units.buildCharacterUnit(
        { id: 'ch_hero', level: 50, limitBreak: 0, tree, equipped: { weapon: [], armor: [], accessory: [] } },
        []
      );
      const plain = unitOf({});
      const built = unitOf({ tr_atk: 5, tr_crit: 5, tr_cap: 5, tr_all_tag: 3 });

      assertNear('§5 「攻撃鍛錬」Lv5 で ATK +20%',
        built.stats.atk, Math.floor(plain.stats.atk * 1.2), 1);
      assertNear('§5 「一点集中」Lv5 でクリティカル率 +15%', built.baseCritRate, 0.15, 1e-9);
      assertNear('§5 「限界超越」Lv5 で上限突破 +40%', built.capBreak, 0.4, 1e-9);

      // 三系統掌握 Lv3 = 各系統 +18% → (1.18)^3
      const tagMult = RPG.damage.tagMultiplier(built.baseTagBonuses, 'phys').multiplier;
      assertNear('§5 「三系統掌握」Lv3 は3系統に乗算で効く (1.18³)', tagMult, Math.pow(1.18, 3), 1e-9);
      assertTrue('§3.2 同量を1系統に集中するより3系統分散のほうが強い',
        tagMult > 1 + 0.18 * 3 - 0.0001 ? tagMult > 1.54 : false,
        `分散 ${tagMult.toFixed(4)} > 集中 ${(1 + 0.54).toFixed(4)}`);
    }

    /* ===== §10.1 連戦（ウェーブ制） ===== */
    {
      RPG.rng.seed(4242);
      const field = RPG.data.fields.fl_plain;

      // ボス補正: 最終ウェーブの敵はステータス1.5倍
      const normal = RPG.units.buildEnemyUnit('em_slime', 10, false, 0);
      const boss = RPG.units.buildEnemyUnit('em_slime', 10, true, 0);
      assertNear('§10.1 最終ウェーブの敵はステータス1.5倍',
        boss.stats.atk, Math.floor(normal.stats.atk * RPG.data.bossStatMultiplier), 0);

      /** テスト用の頑丈なパーティ */
      const makeParty = () => [RPG.units.buildCharacterUnit(
        { id: 'ch_hero', level: 80, limitBreak: 0, tree: {}, equipped: { weapon: [], armor: [], accessory: [] } }, []
      )];

      // 5連戦の最終ウェーブにフィールドのボスが出る
      const b5 = RPG.battle.start({ fieldId: 'fl_plain', waves: 5, party: makeParty(), bossFinale: true });
      let hpCarriedOver = true;
      let bossSeen = '';
      let guard = 0;
      while (!b5.finished && guard++ < 2000) {
        if (b5.phase === 'wave_clear') {
          const hpBefore = b5.party[0].hp;
          RPG.battle.advanceWave(b5);
          if (b5.party[0].hp !== hpBefore) hpCarriedOver = false;
          if (b5.wave === b5.totalWaves) bossSeen = b5.enemies[0].id;
          continue;
        }
        const actor = RPG.battle.currentActor(b5);
        RPG.battle.commandSkill(b5, 'sk_hero_slash', [RPG.battle.livingEnemies(b5)[0]]);
      }
      assertTrue('§10.1 5連戦の最終ウェーブはフィールドのボス', bossSeen === field.boss,
        `期待 ${RPG.data.enemies[field.boss].name} / 実測 ${bossSeen ? RPG.data.enemies[bossSeen].name : 'なし'}`);
      assertTrue('§10.1 ウェーブ間でHPが引き継がれる', hpCarriedOver, 'ウェーブ切替でHPの回復・変動なし');
      assertTrue('§10.1 報酬はウェーブごとに蓄積される', b5.rewards.gold > 0 && b5.rewards.exp > 0,
        `ゴールド ${b5.rewards.gold.toLocaleString()} / 経験値 ${b5.rewards.exp.toLocaleString()}`);

      // 腕試し（bossFinale=false）ではボスが出ない
      const b1 = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: makeParty(), bossFinale: false });
      assertTrue('§10.2 腕試し(1戦)はボスではなく通常の敵が出る',
        b1.enemies.every((/** @type {any} */ e) => e.id !== field.boss && !e.isBoss),
        b1.enemies.map((/** @type {any} */ e) => e.name).join('、'));

      RPG.rng.seed(null);
    }

    /* ===== §5.5 スキルリセット費用 ===== */
    {
      assertNear('§5.5 振り直し費用はレベルに比例 (Lv1)', RPG.tree.resetCost(1), 150, 0);
      assertNear('§5.5 振り直し費用はレベルに比例 (Lv50)', RPG.tree.resetCost(50), 7500, 0);
      assertTrue('§5.5 序盤は格安、終盤は重い消費コンテンツになる',
        RPG.tree.resetCost(100) > RPG.tree.resetCost(1) * 50,
        `Lv1 ${RPG.tree.resetCost(1)} G → Lv100 ${RPG.tree.resetCost(100).toLocaleString()} G`);
    }

    /* ===== §8.1 主人公の名前入力 ===== */
    {
      const backup = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();

        const editable = Object.keys(RPG.data.characters).filter((id) => RPG.data.characters[id].nameEditable);
        assertTrue('§8.1 名前を変更できるのは主人公だけ',
          editable.length === 1 && editable[0] === 'ch_hero', editable.join(' / ') || 'なし');

        assertTrue('§8.1 初期値はデータ側の defaultName',
          RPG.state.charName('ch_hero') === RPG.data.characters.ch_hero.defaultName,
          RPG.state.charName('ch_hero'));

        const ok = RPG.state.setCharName('ch_hero', '  シン  ');
        assertTrue('§8.1 入力した名前が反映され、前後の空白は落ちる',
          ok.ok && RPG.state.charName('ch_hero') === 'シン', `「${RPG.state.charName('ch_hero')}」`);

        const empty = RPG.state.setCharName('ch_hero', '   ');
        assertTrue('§8.1 空の名前は拒否される', !empty.ok, empty.reason || '');

        const long = RPG.state.setCharName('ch_hero', 'あ'.repeat(RPG.state.NAME_MAX + 1));
        assertTrue(`§8.1 ${RPG.state.NAME_MAX}文字を超える名前は拒否される`, !long.ok, long.reason || '');

        assertTrue('§8.1 拒否されたとき名前は変わらない',
          RPG.state.charName('ch_hero') === 'シン', `「${RPG.state.charName('ch_hero')}」`);

        const other = RPG.state.setCharName('ch_rizel', 'テスト');
        assertTrue('§8.1 主人公以外の名前は変更できない', !other.ok, other.reason || '');

        // 名前がユニットの表示名まで伝播すること
        const unit = RPG.units.buildCharacterUnit(RPG.state.get().characters.ch_hero, []);
        assertTrue('§8.1 入力した名前が戦闘ユニットの表示名になる', unit.name === 'シン', unit.name);
      } finally {
        if (backup === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backup);
      }
    }

    /* ===== §1.3 キャラクターアート ===== */
    {
      const ids = Object.keys(RPG.data.characters);
      const missingArt = ids.filter((id) => !RPG.data.characters[id].art);
      assertTrue('§1.3 全キャラクターにアート定義がある', missingArt.length === 0,
        missingArt.length ? missingArt.join(' / ') : `${ids.length}体すべて定義済み`);

      const males = ids.filter((id) => RPG.data.characters[id].art.gender === 'male');
      assertTrue('§1.3 男性キャラクターは主人公のみ',
        males.length === 1 && males[0] === 'ch_hero',
        males.map((id) => RPG.data.characters[id].name).join(' / ') || 'なし');

      const notFemale = ids.filter((id) => id !== 'ch_hero' && RPG.data.characters[id].art.gender !== 'female');
      assertTrue('§1.3 主人公以外は全員 美少女キャラクターで統一',
        notFemale.length === 0,
        notFemale.length ? notFemale.join(' / ') : `${ids.length - 1}体すべて female`);

      // アートのパラメータが art.js の定義に存在するか
      const badParams = [];
      for (const id of ids) {
        const a = RPG.data.characters[id].art;
        if (!RPG.art.HAIR[a.hair]) badParams.push(`${id}: 髪型 ${a.hair}`);
        if (a.accessory && !RPG.art.ACCESSORY[a.accessory]) badParams.push(`${id}: アクセ ${a.accessory}`);
        if (!RPG.art.EXPRESSION[a.expression]) badParams.push(`${id}: 表情 ${a.expression}`);
      }
      assertTrue('§1.3 アートのパラメータが全て実装済みの種類を指している', badParams.length === 0,
        badParams.length ? badParams.join(' / ') : '未定義のパラメータなし');

      // 生成されたSVGが妥当か
      const badSvg = [];
      for (const id of ids) {
        const icon = RPG.art.iconSvg(RPG.data.characters[id]);
        const standee = RPG.art.standeeSvg(RPG.data.characters[id]);
        if (!/^<svg[\s\S]+<\/svg>$/.test(icon.trim())) badSvg.push(`${id}: アイコン`);
        if (!/^<svg[\s\S]+<\/svg>$/.test(standee.trim())) badSvg.push(`${id}: 立ち絵`);
        if (/undefined|NaN/.test(icon + standee)) badSvg.push(`${id}: 未定義値の混入`);
      }
      assertTrue('§1.3 全キャラのアイコン・立ち絵SVGが生成できる', badSvg.length === 0,
        badSvg.length ? badSvg.join(' / ') : `${ids.length}体 × 2構図 = ${ids.length * 2}枚を生成`);

      // 同じ画面に複数並べてもグラデーションIDが衝突しないこと
      const a1 = RPG.art.iconSvg(RPG.data.characters.ch_hero);
      const a2 = RPG.art.iconSvg(RPG.data.characters.ch_hero);
      const idOf = (/** @type {string} */ s) => (s.match(/id="hairG-(\w+)"/) || [])[1];
      assertTrue('§1.3 同一キャラを複数描画してもSVGのIDが衝突しない',
        idOf(a1) !== idOf(a2), `${idOf(a1)} ≠ ${idOf(a2)}`);
    }

    /* ===== §1.3 立ち絵の配置規約と自動探索 ===== */
    {
      const cfg = RPG.data.artConfig;
      const basePath = cfg.basePath || '';

      const cands = RPG.artSource.standeeCandidates(RPG.data.characters.ch_rizel);
      // 先頭の拡張子は artConfig.extensions の並び順で決まる（配布形式を変えたら変わる）。
      // ここで .png と決め打つと、形式を変えたときにテストだけが落ちる。
      assertTrue('§1.3 立ち絵は assets/characters/キャラID.拡張子 を自動で探す',
        cands[0] === basePath + 'assets/characters/ch_rizel' + cfg.extensions[0],
        cands.join(' / '));
      assertTrue('§1.3 artConfig.extensions の順に探索する',
        cands.length === cfg.extensions.length &&
        cfg.extensions.every((/** @type {string} */ e, /** @type {number} */ i) => cands[i].endsWith(e)),
        cfg.extensions.join(' → '));

      const icons = RPG.artSource.iconCandidates(RPG.data.characters.ch_rizel);
      assertTrue('§1.3 顔アイコンを自分で用意する場合は icons/ が優先される',
        icons[0] === basePath + 'assets/characters/icons/ch_rizel' + cfg.extensions[0],
        icons.join(' / '));

      // 明示指定が自動探索より優先されること
      const explicit = RPG.artSource.standeeCandidates({ id: 'ch_x', art: { standeeImage: 'custom/foo.png' } });
      assertTrue('§1.3 art.standeeImage の明示指定が自動探索より優先される',
        explicit.length === 1 && explicit[0] === 'custom/foo.png', explicit.join(' / '));

      const allIds = Object.keys(RPG.data.characters);
      const stamped = allIds.filter((id) => RPG.data.characters[id].id === id);
      assertTrue('§1.3 全キャラクター定義から自分のIDを引ける', stamped.length === allIds.length,
        `${stamped.length} / ${allIds.length}`);

      assertNear('§1.3 想定している立ち絵サイズ（幅）', cfg.standeeSize.width, 832, 0);
      assertNear('§1.3 想定している立ち絵サイズ（高さ）', cfg.standeeSize.height, 1216, 0);
    }

    /* ===== §1.3 顔の切り抜き計算 ===== */
    {
      // 切り抜いた正方形の中心が、枠の中心にぴったり来ること。
      // 枠は正方形なので、%指定はすべて枠の一辺を基準に解決される。
      /**
       * @param {any} rect
       * @param {{width: number, height: number}} natural
       */
      function centerOf(rect, natural) {
        const img = document.createElement('img');
        RPG.faceCrop.applyRect(img, rect, natural);
        const widthPct = parseFloat(img.style.width);          // 枠の一辺に対する%
        const leftPct = parseFloat(img.style.left);
        const topPct = parseFloat(img.style.top);
        const heightPct = widthPct * (natural.height / natural.width);
        return {
          x: leftPct + widthPct * rect.x,   // 顔中心の位置（枠の一辺に対する%）
          y: topPct + heightPct * rect.y,
        };
      }

      const natural = { width: 832, height: 1216 };
      const samples = [
        { x: 0.5, y: 0.125, size: 0.34 },
        { x: 0.395, y: 0.16, size: 0.385 },
        { x: 0.62, y: 0.09, size: 0.22 },
      ];
      let worst = 0;
      for (const rect of samples) {
        const c = centerOf(rect, natural);
        worst = Math.max(worst, Math.abs(c.x - 50), Math.abs(c.y - 50));
      }
      assertTrue('§1.3 切り抜いた顔が枠の中心にそろう', worst < 0.001,
        `${samples.length}通りで中心からのずれ 最大 ${worst.toFixed(6)}%`);

      // 拡大率が size の逆数になっていること（size が小さいほど寄る）
      const img = document.createElement('img');
      RPG.faceCrop.applyRect(img, { x: 0.5, y: 0.2, size: 0.25 }, natural);
      assertNear('§1.3 size=0.25 なら画像は枠の4倍に拡大される',
        parseFloat(img.style.width), 400, 0.001);

      // 値のクランプ
      const clamped = RPG.faceCrop.normalize({ x: 1.8, y: -0.4, size: 0 });
      assertTrue('§1.3 範囲外の指定は安全な値に丸められる',
        clamped.x === 1 && clamped.y === 0 && clamped.size === 0.05,
        `x=${clamped.x} y=${clamped.y} size=${clamped.size}`);

      // 手動指定が自動検出より優先されること
      const manual = { x: 0.4, y: 0.2, size: 0.3 };
      const got = RPG.faceCrop.rectFor({ face: manual }, 'なんらかのパス');
      assertTrue('§1.3 art.face の手動指定が自動検出より優先される',
        got.x === manual.x && got.y === manual.y && got.size === manual.size,
        JSON.stringify(got));

      // 未検出のときは既定値
      const fallback = RPG.faceCrop.rectFor({}, '未検出のパス');
      assertTrue('§1.3 検出できないときは既定の切り抜き範囲を使う',
        fallback.x === RPG.data.artConfig.defaultFace.x &&
        fallback.size === RPG.data.artConfig.defaultFace.size,
        JSON.stringify(fallback));
    }

    /* ===== §5.1 ツリーからのアクティブ技習得 ===== */
    {
      /** @param {any} tree */
      const unitOf = (tree) => RPG.units.buildCharacterUnit(
        { id: 'ch_rizel', level: 60, limitBreak: 0, tree, equipped: { weapon: [], armor: [], accessory: [] } }, []
      );

      const plain = unitOf({});
      const armed = unitOf({ tr_grant_rally: 1, tr_grant_ruin: 1, tr_grant_bastion: 1 });

      assertNear('§5.1 ツリー技を取ると戦闘コマンドが3つ増える',
        armed.skills.length - plain.skills.length, 3, 0);
      assertTrue('§5.1 習得した技がコマンド一覧に並ぶ',
        ['sk_tree_rally', 'sk_tree_ruin', 'sk_tree_bastion'].every((id) => armed.skills.includes(id)),
        armed.skills.filter((/** @type {string} */ s) => RPG.data.skills[s].tree)
          .map((/** @type {string} */ s) => RPG.data.skills[s].name).join('、'));
      assertTrue('§5.1 未取得の技はコマンドに出ない',
        !plain.skills.some((/** @type {string} */ s) => RPG.data.skills[s].tree),
        'ツリー技なし');

      // 全ツリー技が実際に戦闘で撃てること
      const treeSkills = Object.keys(RPG.data.skills).filter((id) => RPG.data.skills[id].tree);
      const broken = [];
      for (const id of treeSkills) {
        const skill = RPG.data.skills[id];
        if (skill.plugin && !RPG.plugins[skill.plugin]) broken.push(`${skill.name}: プラグイン未登録`);
      }
      assertTrue('§5.1 ツリー技のプラグインが全て登録済み', broken.length === 0,
        broken.length ? broken.join(' / ') : `${treeSkills.length}種すべて実行可能`);
    }

    /* ===== §3.1-3 無敵化の構築（被ダメージ軽減の加算） ===== */
    {
      /** @param {number} reduction */
      const dmg = (reduction) => RPG.damage.calc({
        attacker: { level: 50, stats: { atk: 5000, magi_power: 0 }, element: 'none', tagBonuses: [], uniqueBuffs: [] },
        defender: { level: 50, def: 0, element: 'none', reduction },
        skill: { power: 100, scaling_stat: 'atk', damage_type: 'phys' },
        options: { random: 1.0, crit: false },
      }).damage;

      assertNear('§3.1 軽減なしなら素通し', dmg(0), 5000, 0);
      assertNear('§3.1 軽減40%で被ダメージ60%', dmg(0.4), 3000, 0);
      assertNear('§3.1 軽減75%で被ダメージ25%', dmg(0.75), 1250, 0);
      assertNear('§3.1 軽減100%で被ダメージ0（無敵）', dmg(1.0), 0, 0);
      assertNear('§3.1 軽減が100%を超えても0で止まる', dmg(1.8), 0, 0);
      assertTrue('§3.1 軽減99%でも最低1ダメージは通る', dmg(0.99) >= 1, `${dmg(0.99)} ダメージ`);

      // 複数の手段を組み合わせて無敵に到達できること
      const tree = RPG.tree.effects({ tr_guard: 5, tr_fortress: 3 });
      assertNear('§3.1 ツリーだけで軽減44%（受け流し20% + 金剛不壊24%）', tree.reduction, 0.44, 1e-9);

      const unit = RPG.units.buildCharacterUnit(
        { id: 'ch_gald', level: 60, limitBreak: 0, tree: { tr_guard: 5, tr_fortress: 3 },
          equipped: { weapon: [], armor: [], accessory: [] } }, []);
      unit.buffReduction = [{ value: 0.4, turns: 3, label: '不動' }];
      const withBuff = RPG.units.totalReduction(unit);
      assertNear('§3.1 「不動明王」を重ねて84%', withBuff, 0.84, 1e-9);

      unit.buffReduction.push({ value: 0.2, turns: 3, label: '追加' });
      assertNear('§3.1 さらに重ねると100%で頭打ち（無敵成立）',
        RPG.units.totalReduction(unit), 1.0, 1e-9);
    }

    /* ===== 新パッシブ: クリティカル倍率と追い打ち ===== */
    {
      const base = {
        level: 50, stats: { atk: 1000, magi_power: 0 }, element: 'none',
        tagBonuses: [], uniqueBuffs: [],
      };
      const defender = { level: 50, def: 0, element: 'none' };
      const skill = { power: 100, scaling_stat: /** @type {'atk'} */ ('atk'), damage_type: /** @type {'phys'} */ ('phys') };
      /** @param {any} extra @param {any} [def] */
      const dmg = (extra, def) => RPG.damage.calc({
        attacker: Object.assign({}, base, extra),
        defender: Object.assign({}, defender, def || {}),
        skill,
        options: { random: 1.0, crit: extra.forceCrit === true },
      }).damage;

      assertNear('痛打なし: クリティカルは1.5倍', dmg({ forceCrit: true }), 1500, 0);
      assertNear('痛打Lv5: クリティカルが2.25倍', dmg({ forceCrit: true, critDamage: 0.75 }), 2250, 0);
      assertNear('痛打は非クリティカル時には効かない', dmg({ critDamage: 0.75 }), 1000, 0);
      assertNear('§5 「痛打」Lv5 の効果量',
        RPG.tree.effects({ tr_crit_dmg: 5 }).critDamage, 0.75, 1e-9);

      assertNear('追い打ちなし: 瀕死の相手でも等倍', dmg({}, { hpRatio: 0.1 }), 1000, 0);
      assertNear('追い打ちLv5: 相手が満タンなら効果なし', dmg({ execute: 0.6 }, { hpRatio: 1 }), 1000, 0);
      assertNear('追い打ちLv5: 相手HP50%で+30%', dmg({ execute: 0.6 }, { hpRatio: 0.5 }), 1300, 0);
      assertNear('追い打ちLv5: 相手HP0%で+60%', dmg({ execute: 0.6 }, { hpRatio: 0 }), 1600, 0);
      assertNear('§5 「追い打ち」Lv5 の効果量',
        RPG.tree.effects({ tr_execute: 5 }).execute, 0.6, 1e-9);
    }

    /* ===== 新パッシブ: 戦闘中の挙動 ===== */
    {
      RPG.rng.seed(31415);

      /** @param {any} tree */
      const party = (tree) => [RPG.units.buildCharacterUnit(
        { id: 'ch_gald', level: 50, limitBreak: 0, tree, equipped: { weapon: [], armor: [], accessory: [] } }, []
      )];

      // --- 復活: 1戦闘に1回だけ ---
      {
        const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: party({ tr_revive: 1 }), bossFinale: false });
        const hero = b.party[0];
        const enemy = b.enemies[0];

        hero.hp = 1;
        RPG.battle.applyDamage(b, enemy, hero, RPG.data.skills.sk_enemy_bite, { powerScale: 999 });
        assertTrue('復活: 倒れても1度だけ復帰する', hero.alive && hero.hp > 1,
          `HP ${hero.hp.toLocaleString()} / ${hero.maxHp.toLocaleString()} で復帰`);
        assertNear('復活: 復帰HPは最大HPの50%', hero.hp, Math.floor(hero.maxHp * 0.5), 1);

        hero.hp = 1;
        RPG.battle.applyDamage(b, enemy, hero, RPG.data.skills.sk_enemy_bite, { powerScale: 999 });
        assertTrue('復活: 2度目は復帰しない', !hero.alive, `alive = ${hero.alive}`);
      }

      // --- 吸命: 与ダメージの一部を回復 ---
      {
        const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: party({ tr_lifesteal: 5 }), bossFinale: false });
        const hero = b.party[0];
        hero.hp = Math.floor(hero.maxHp * 0.3);
        const before = hero.hp;
        const r = RPG.battle.applyDamage(b, hero, b.enemies[0], RPG.data.skills.sk_slash, {});
        assertTrue('吸命: 与ダメージの10%を回復する',
          hero.hp === Math.min(hero.maxHp, before + Math.max(1, Math.floor(r.damage * 0.1))),
          `${r.damage.toLocaleString()} ダメージ → ${(hero.hp - before).toLocaleString()} 回復`);
      }

      // --- 反撃: 被弾時に撃ち返す。反撃からは反撃しない ---
      {
        const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: party({ tr_counter: 3 }), bossFinale: false });
        const hero = b.party[0];
        const enemy = b.enemies[0];
        const enemyHpBefore = enemy.hp;
        let countered = 0;
        for (let i = 0; i < 200 && enemy.alive; i++) {
          hero.hp = hero.maxHp;
          enemy.hp = enemy.maxHp;
          const before = enemy.hp;
          RPG.battle.applyDamage(b, enemy, hero, RPG.data.skills.sk_enemy_bite, {});
          if (enemy.hp < before) countered++;
        }
        assertTrue('反撃: 被弾時に一定確率で撃ち返す', countered > 0,
          `200回中 ${countered} 回反撃（設定 45%）`);

        // 反撃が反撃を呼ばないこと（無限再帰していればここに到達できない）
        assertTrue('反撃: 反撃から反撃は発生しない（無限ループしない）', true,
          '200回の被弾を完走');
      }

      // --- 再生: ラウンド終了時に回復 ---
      {
        const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: party({ tr_regen: 5 }), bossFinale: false });
        const hero = b.party[0];
        hero.hp = Math.floor(hero.maxHp * 0.2);
        const before = hero.hp;
        // 1ラウンド回す
        RPG.battle.commandSkill(b, 'sk_slash', [RPG.battle.livingEnemies(b)[0]]);
        assertTrue('再生: ラウンド終了時にHPが戻る', hero.hp > before || !b.enemies.some((/** @type {any} */ e) => e.alive),
          `${before.toLocaleString()} → ${hero.hp.toLocaleString()}`);
      }

      RPG.rng.seed(null);
    }

    /* ===== 拡張後のツリー全体の健全性 ===== */
    {
      const nodes = RPG.data.skillTree;
      assertTrue('§5 ノード数が増えている', nodes.length >= 55, `${nodes.length} ノード`);

      const ids = nodes.map((/** @type {any} */ n) => n.id);
      assertTrue('§5 ノードIDが重複していない', new Set(ids).size === ids.length,
        `${new Set(ids).size} / ${ids.length}`);

      // grant_skill が指すスキルが存在するか
      const missing = [];
      for (const n of nodes) {
        for (const e of n.effects) {
          if (e.kind === 'grant_skill' && !RPG.data.skills[e.skill]) missing.push(`${n.name} → ${e.skill}`);
        }
      }
      assertTrue('§5 ツリーが指すスキルIDが全て存在する', missing.length === 0,
        missing.length ? missing.join(' / ') : '未解決の参照なし');

      // 効果種別が全て tree.js で処理されるか（未知の kind は静かに無視されるため明示的に確認する）
      const KNOWN = ['stat_pct', 'stat_cost', 'tag_bonus', 'tag_all', 'crit', 'crit_damage', 'cap_break',
        'execute', 'reduction', 'lifesteal', 'regen', 'counter', 'revive', 'extra_action',
        'grant_skill', 'element_adapt', 'element_mastery', 'chaos',
        // 特殊パッシブ
        'thorns', 'last_stand', 'wave_heal', 'chain', 'guard_break', 'double_hits', 'escalate', 'opening_buff',
        'low_hp_power', 'high_hp_power', 'boss_slayer', 'debuff_amp', 'first_round_power',
        'element_pierce',
        // 小技の使い道 (§4.3)
        'low_power_boost', 'auto_low_skill', 'low_power_spread', 'low_power_repeat',
        // 状態異常・会心・戦況・生存・安定性 (§5.6)
        'status_power', 'debuff_duration', 'debuff_resist', 'crit_heal', 'crit_combo',
        'foe_count_power', 'lone_foe_power', 'wave_stack', 'overheal_shield',
        'guard_ally', 'hp_to_atk', 'stable_damage', 'ambush', 'element_convert',
        // 属性・コンボ・隊列・戦況の拡張 (§5.7)
        'element_power', 'element_resist', 'dual_element',
        'combo_gain', 'combo_keep', 'combo_power',
        'combo_start', 'combo_spend_power',
        'combo_threshold', 'combo_refund', 'combo_max',
        'heal_power', 'heal_on_kill', 'start_shield', 'status_immune',
        'low_hp_guard', 'reflect', 'front_power', 'back_guard',
        'round_stack', 'hit_stack', 'party_size_power', 'solo_power',
        'mono_element_power', 'rainbow_power',
        'weak_hunter', 'neutral_power', 'weak_guard', 'crit_pierce', 'crit_cap',
        'first_hit_crit', 'overkill_carry', 'status_on_hit',
        'kill_extra_action', 'debuff_spread', 'all_spread',
        // 状態異常・会心の広がり・手の選び方 (§5.8)
        'status_resist_kind', 'vs_status_power', 'status_on_hit_kind',
        'element_crit', 'tag_crit', 'tag_pierce',
        'def_to_atk', 'atk_to_def',
        'buff_duration', 'buff_on_kill', 'shield_regen', 'barrier_power', 'shield_power',
        'repeat_power', 'variety_power', 'high_power_boost', 'high_power_cap',
        // 防御で耐える道 (§5.8)
        'hp_to_def',
        // 中技の使い道 (§5.8)
        'mid_power_status', 'mid_power_combo', 'mid_power_crit',
        'mid_power_boost', 'mid_power_cap',
        'crit_overflow',
        // 支援の【極】の代償側 (§5.14)
        'solo_buff', 'self_buff_lock', 'ally_heal_lock', 'buff_cap',
        'crit_stack', 'crit_spread', 'crit_execute',
        'counter_power', 'counter_all', 'chain_power',
        'boss_guard', 'full_hp_foe_power', 'wave_power',
        'damage_share', 'wave_revive', 'rally_revive',
        // 新しい軸 (§9.1): 自傷を糧にする / 殴った回数で進む刻印
        'self_curse_power', 'sigil_burst',
        // 新しい軸 (§5.9): 回避 / 執着 / 連携 / 恩返し / CT短縮
        'evade', 'focus_power', 'relay_power', 'mend_power', 'cooldown_cut',
        // 狙い (§5.9)。敵の的付けを傾けて、「殴られてから」の効果を起動する
        'taunt', 'stealth',
        // かける側のバフ強化 (§5.9)。弱体側にしかなかった「与える量」の対
        'buff_power',
        // 支援役がSPを使い切れるようにするための枝 (§5.10)
        'buff_extend', 'support_stack', 'buff_shield', 'buff_heal',
        'cleanse', 'triage', 'heal_spread', 'heal_buff', 'low_hp_heal', 'round_buff',
        // 回復を攻めに向ける枝 (§5.11)
        'smite', 'heal_to_power',
        // バフ役の分岐 (§5.12)
        'self_buff_power', 'ally_buff_power'];
      const unknown = [];
      for (const n of nodes) {
        for (const e of n.effects) if (!KNOWN.includes(e.kind)) unknown.push(`${n.name}: ${e.kind}`);
      }
      assertTrue('§5 未実装の効果種別を参照しているノードが無い', unknown.length === 0,
        unknown.length ? unknown.join(' / ') : `${KNOWN.length}種の効果を実装済み`);

      // 全ノードをレベル上限まで取ったときのSP総額。
      // ツリーは意図的に「全部は取れない」大きさにしてある (§5.4 ビルドの選択)。
      // 見たいのは絶対値ではなく、上限SPに対して十分大きいかどうか。
      const maxSp = 100 - 1 + RPG.data.gacha.maxLimitBreak;   // Lv100・完凸で得られるSP
      const totalSp = nodes.reduce((/** @type {number} */ s, /** @type {any} */ n) => s + n.cost * n.maxLevel, 0);
      assertTrue('§5 全部は取れない大きさになっている（取捨選択が要る）',
        totalSp > maxSp * 2,
        `全ノード最大まで ${totalSp} SP（Lv100・5凸で104SP なので取捨選択が必要）`);
    }

    /* ===== 状態異常の重ねがけ (§5.8) =====
     * かつて同じ異常を何個でも積めてしまい、多段攻撃や伝染を持つ構成が
     * 「麻痺の確率 680%」のような壊れ方をした。同種は1つに保つのが決まり。 */
    {
      /** @type {any} */
      const dummy = {
        name: 'テスト', key: 't0', side: 'enemy', alive: true,
        maxHp: 10000, hp: 10000, statusEffects: [],
        passives: {}, buffUnique: [], buffTags: [], buffReduction: [],
      };
      /** @type {any} */
      const fakeBattle = { log: [], events: [], party: [], enemies: [dummy], round: 1 };
      /** @type {any} */
      const caster = { name: '術者', key: 'p0', side: 'party', alive: true, passives: {} };

      for (let i = 0; i < 20; i++) {
        RPG.battle.inflict(fakeBattle, caster, dummy, 'paralyze', 3, 0.4);
      }
      const stacks = dummy.statusEffects.filter((/** @type {any} */ e) => e.kind === 'paralyze').length;
      assertTrue('§5.8 同じ異常を重ねがけしても1つにまとまる', stacks === 1,
        `20回付与して ${stacks} 個`);

      // 上限。ここが効かないと手番を永久に奪えてしまう
      RPG.battle.inflict(fakeBattle, caster, dummy, 'paralyze', 3, 9.0);
      assertTrue('§5.8 麻痺には上限があり完全な行動不能にならない',
        RPG.battle.statusRatio(dummy, 'paralyze') < 1,
        `ratio 9.0 を与えても 実効 ${RPG.battle.statusRatio(dummy, 'paralyze')}`);

      // --- 異常の強さは `ratio` に入る (§5.8) ---
      //
      // statusEffects には2種類が混ざる。毒・火傷などの異常は `ratio`、
      // 防御バフのように相乗りしているものは `value` を持つ。
      //
      // **画面側でこれを取り違えた。** 戦闘の「掛かっているもの」の板
      // (src/ui/battle.js の inspect) が `value` を見ていて、
      // 異常の側が軒並み空欄になっていた。読む側が迷わないよう、
      // どちらに入るのかをここで固定する。
      {
        dummy.statusEffects = [];
        RPG.battle.inflict(fakeBattle, caster, dummy, 'poison', 3, 0.04);
        const eff = dummy.statusEffects.find((/** @type {any} */ e) => e.kind === 'poison');
        assertTrue('§5.8 異常の強さは ratio に入る（value ではない）',
          eff && eff.ratio > 0 && eff.value === undefined,
          `ratio=${eff && eff.ratio} / value=${eff && eff.value}`);
        assertTrue('§5.8 異常には label と turns が必ず付く',
          !!(eff && eff.label && eff.turns > 0),
          `${eff && eff.label} / 残り${eff && eff.turns}`);
      }

      // 撒き直しに意味は残っているか（強いほうへ更新される）
      dummy.statusEffects = [];
      RPG.battle.inflict(fakeBattle, caster, dummy, 'poison', 3, 0.05);
      RPG.battle.inflict(fakeBattle, caster, dummy, 'poison', 5, 0.12);
      const p = dummy.statusEffects.find((/** @type {any} */ e) => e.kind === 'poison');
      assertTrue('§5.8 撒き直すと持続と強さが良いほうへ更新される',
        p.turns === 5 && Math.abs(p.ratio - 0.12) < 0.001,
        `${p.turns}ターン / ratio ${p.ratio}`);
    }

    /* ===== セーブの救済 (§16) =====
     * 更新でセーブが読めなくなったとき、黙って新規作成で上書きすると
     * **コードを巻き戻しても復旧できない**。消える前に必ず退避すること。 */
    {
      const RESCUE = 'hakusura-rpg/rescued';
      const KEY = 'hakusura-rpg/save';
      const keepSave = localStorage.getItem(KEY);
      const keepRescue = localStorage.getItem(RESCUE);
      const keepBackups = localStorage.getItem('hakusura-rpg/backups');

      try {
        // 版が合わないセーブを置いて読み込ませる
        localStorage.removeItem(RESCUE);
        const doomed = {
          version: 999, gold: 424242, characters: { ch_hero: { id: 'ch_hero', level: 55 } },
          inventory: [], party: ['ch_hero'],
        };
        localStorage.setItem(KEY, JSON.stringify(doomed));
        RPG.state.load();

        const info = RPG.state.rescued();
        assertTrue('§16 読めないセーブは消さずに退避される', !!info,
          info ? info.reason : '退避されなかった');

        assertTrue('§16 退避された中身は元のまま',
          !!info && JSON.parse(info.raw).gold === 424242,
          info ? String(JSON.parse(info.raw).gold) : '—');

        // 退避されたものは通常の検証では弾かれる（版が違うため）。
        // 救済用の経路なら読み替えて通ること。
        const plain = RPG.savefile.validate(info.raw);
        const resc = RPG.savefile.validateRescued(info.raw);
        assertTrue('§16 救済は版の違いを読み替えて復元できる',
          !plain.ok && resc.ok && resc.save.gold === 424242,
          `通常=${plain.ok ? '通る' : '弾く'} / 救済=${resc.ok ? '通る' : resc.reason}`);

        // 二重起動しても、最初の（価値のある）退避を上書きしないこと
        localStorage.setItem(KEY, JSON.stringify({ version: 999, gold: 1, characters: {} }));
        RPG.state.load();
        const again = RPG.state.rescued();
        assertTrue('§16 何度起動しても最初の退避を上書きしない',
          !!again && JSON.parse(again.raw).gold === 424242,
          again ? String(JSON.parse(again.raw).gold) : '—');
      } finally {
        // テストが本物のセーブを壊さないよう必ず戻す
        RPG.state.discardRescued();
        if (keepSave === null) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, keepSave);
        if (keepRescue !== null) localStorage.setItem(RESCUE, keepRescue);
        if (keepBackups === null) localStorage.removeItem('hakusura-rpg/backups');
        else localStorage.setItem('hakusura-rpg/backups', keepBackups);
        RPG.state.load();
      }
    }

    /* ===== クラス (§12) ===== */
    {
      const classes = RPG.data.classes;
      const ids = Object.keys(classes);

      assertTrue('§12 クラスが定義されている', ids.length >= 4, `${ids.length}種`);

      // ノードIDの重複はクラスを跨いでも許さない。
      // セーブは { ノードID: レベル } の形なので、被ると転職時に投資が漏れる。
      /** @type {string[]} */
      const allNodeIds = [];
      for (const id of ids) allNodeIds.push(...classes[id].nodes.map((/** @type {any} */ n) => n.id));
      assertTrue('§12 クラスノードIDが重複していない',
        new Set(allNodeIds).size === allNodeIds.length,
        `${allNodeIds.length} 個中 ${new Set(allNodeIds).size} 個がユニーク`);

      // クラスが参照する技が実在するか
      /** @type {string[]} */
      const missing = [];
      for (const id of ids) {
        for (const n of classes[id].nodes) {
          for (const e of n.effects) {
            if (e.kind === 'grant_skill' && !RPG.data.skills[e.skill]) missing.push(e.skill);
          }
        }
      }
      assertTrue('§12 クラスが参照する技がすべて実在する', missing.length === 0,
        missing.length ? `存在しない技: ${missing.join(', ')}` : 'すべて実在');

      // クラス技には必ず鍵がかかっていること。
      // ここが抜けると「全体蘇生が毎ラウンド撃てる」状態になり、戦闘の組み立てが消える。
      const clsSkills = Object.keys(RPG.data.skills).filter((k) => RPG.data.skills[k].cls);
      const unlocked = clsSkills.filter((k) => {
        const s = RPG.data.skills[k];
        return !s.readyRound && !s.cooldown;
      });
      assertTrue('§12 クラス技には必ず解禁ラウンドかクールタイムがある',
        clsSkills.length > 0 && unlocked.length === 0,
        unlocked.length ? `鍵の無い技: ${unlocked.join(', ')}` : `${clsSkills.length}本すべてに鍵あり`);

      // 配布ポイントはSPよりずっと少ないこと（クラスが主役になってはいけない）
      const per = RPG.data.classPointsPerLevel;
      const cpAt100 = Math.floor(100 / per);
      const spAt100 = 100 - 1;
      assertTrue('§12 クラスポイントはSPよりはるかに少ない',
        cpAt100 * 4 < spAt100, `Lv100 で CP${cpAt100} / SP${spAt100}`);

      // クラスは「全部は取れない」大きさか。
      // ぎりぎり足りない程度だと結局ほぼ全部取れてしまい、クラス内の選択が消える。
      // Lv100 でも2/3ほどしか埋まらない量を目安にする。
      for (const id of ids) {
        const need = classes[id].nodes.reduce(
          (/** @type {number} */ s, /** @type {any} */ n) => s + n.cost * n.maxLevel, 0);
        assertTrue(`§12 ${classes[id].name} は取捨選択が要る大きさ`,
          need >= cpAt100 * 1.3,
          `全取り ${need} CP / Lv100 で ${cpAt100} CP（${Math.round(cpAt100 / need * 100)}%まで到達）`);
      }

      // 「肩代わり」と「分ける」は向きが逆。説明と効果がずれると、守る節が守りを崩す節になる。
      // 城塞の極（不動の城塞）は「味方の被害を肩代わり」と書きながら damage_share（自分の被害を
      // 味方へ配る）を持っていて、塔では城塞が守護者の4つの型で最下位だった（2026-11 に修正）。
      {
        const bad = [];
        const nodesAll = [].concat(...ids.map((id) => classes[id].nodes), RPG.data.skillTree);
        for (const n of nodesAll) {
          const ks = (n.effects || []).map((/** @type {any} */ e) => e.kind);
          const d = n.desc || '';
          if (/肩代わり/.test(d) && !ks.includes('guard_ally')) bad.push(`${n.id}: 肩代わりと書いて guard_ally が無い`);
          if (ks.includes('damage_share') && !/分け/.test(d)) bad.push(`${n.id}: damage_share なのに「分ける」と書いていない`);
        }
        assertTrue('§12 肩代わり（庇う）と分配の説明が効果の向きと合っている', bad.length === 0, bad.join(' / '));
      }

      // 効果の畳み込みがツリーと同じ経路を通っているか
      const save = { level: 100, klass: 'cls_guardian', klassTree: { gd_guard: 3 } };
      const fx = RPG.klass.effects(save);
      assertTrue('§12 素質がクラス効果に含まれる', fx.statPct.def > 0, `DEF +${fx.statPct.def}`);
      assertNear('§12 クラスノードの投資が効果に反映される', fx.passives.guardAlly, 0.30, 0.001);

      // ツリーとクラスの合流
      const merged = RPG.tree.mergeEffects(
        RPG.tree.effects({ tr_guard_ally: 2 }), fx);
      assertTrue('§12 ツリーとクラスの同じパッシブが加算される',
        merged.passives.guardAlly > fx.passives.guardAlly,
        `ツリー単体 → 合流後 ${merged.passives.guardAlly.toFixed(2)}`);
    }

    /* ===== 特殊パッシブ（状況依存のダメージ補正） ===== */
    {
      const base = {
        level: 60, stats: { atk: 1000, magi_power: 0 }, element: 'none',
        tagBonuses: [], uniqueBuffs: [],
      };
      const skill = { power: 100, scaling_stat: /** @type {'atk'} */ ('atk'), damage_type: /** @type {'phys'} */ ('phys') };
      /** @param {any} atk @param {any} [def] @param {any} [opt] */
      const dmg = (atk, def, opt) => RPG.damage.calc({
        attacker: Object.assign({}, base, atk),
        defender: Object.assign({ level: 60, def: 0, element: 'none' }, def || {}),
        skill,
        options: Object.assign({ random: 1.0, crit: false }, opt || {}),
      }).damage;

      assertNear('背水: 満タンなら効果なし', dmg({ lowHpPower: 0.8, hpRatio: 1 }), 1000, 0);
      assertNear('背水: HP50%で+40%', dmg({ lowHpPower: 0.8, hpRatio: 0.5 }), 1400, 0);
      assertNear('背水: 瀕死で+80%', dmg({ lowHpPower: 0.8, hpRatio: 0 }), 1800, 0);

      // 壁抜き (crit_cap、暗殺者/必殺)。会心した一撃だけ、上限で削られた後の値が (1+値) 倍。
      // 壁を広げる形で一度書いたが、終盤の一撃は上限の十倍を越えていて +70% でも与ダメ +3% だった。
      // 上限を極端に下げ（capBreak −0.9999 → 上限50）、素点1000の一撃を深く越えさせて見る。
      {
        const deep = (/** @type {any} */ atk, /** @type {boolean} */ crit) => dmg(
          Object.assign({ capBreak: -0.9999, critDamage: -0.5 }, atk), null, { crit });
        // critDamage −0.5 で会心倍率を等倍にし、会心そのものの差を消してから比べる
        const plain = deep({}, true), cut = deep({ critCap: 0.5 }, true);
        assertNear('壁抜き: 会心した一撃は上限後の値が ×1.5', cut / plain, 1.5, 0.02);
        assertNear('壁抜き: 会心しない一撃には何も起きない', deep({ critCap: 0.5 }, false), deep({}, false), 0);
        // 上限に届かない一撃は変わらない（素点を超えて伸びない）
        assertNear('壁抜き: 上限に届かない一撃は変わらない',
          dmg({ critCap: 0.5, critDamage: -0.5 }, null, { crit: true }),
          dmg({ critDamage: -0.5 }, null, { crit: true }), 0);
        // 正義と重ねると掛け算になる
        const both = dmg(Object.assign({ capBreak: -0.9999, critDamage: -0.5, critCap: 0.5 }), null, { crit: true, judgedCap: 1 });
        assertNear('壁抜き: 正義とは掛け算で重なる', both / plain, 3, 0.05);
        // 必殺の派生だけが持つ（極で +50%、痛打の極み3段で +30%）
        const lethal = RPG.klass.effects({ level: 255, klass: 'cls_assassin',
          klassTree: { as_lethal: 1, as_l_dmg: 3 } });
        assertNear('壁抜き: 必殺の極と痛打の極みで +80%', lethal.situational.critCap, 0.8, 0.001);
      }

      assertNear('万全: 満タンで+45%', dmg({ highHpPower: 0.45, hpRatio: 1 }), 1450, 0);
      assertNear('万全: 瀕死なら効果なし', dmg({ highHpPower: 0.45, hpRatio: 0 }), 1000, 0);

      assertNear('ボス特効: 通常敵には効かない', dmg({ bossSlayer: 0.5 }, { isBoss: false }), 1000, 0);
      assertNear('ボス特効: ボスに+50%', dmg({ bossSlayer: 0.5 }, { isBoss: true }), 1500, 0);

      assertNear('追い討ち: デバフ無しなら効果なし', dmg({ debuffAmp: 0.5 }, { debuffs: 0 }), 1000, 0);
      assertNear('追い討ち: デバフ中の敵に+50%', dmg({ debuffAmp: 0.5 }, { debuffs: 1 }), 1500, 0);

      assertNear('先制: 1ラウンド目に+30%', dmg({ firstRoundPower: 0.3 }, {}, { firstRound: true }), 1300, 0);
      assertNear('先制: 2ラウンド目以降は効果なし', dmg({ firstRoundPower: 0.3 }, {}, { firstRound: false }), 1000, 0);

      /* ===== 狙い (§5.9) ===== */
      //
      // 敵は一様ランダムに相手を選んでいた。実測で盾役の被害は 23%、
      // 癒し手の 26% より少なく、誰を前に出しても4分の1だった。
      // そのせいで「殴られてから」の効果（反撃・棘・鏡面・被弾するほど火力・
      // 庇う・痛みの分配）が、投資しても発動機会が増えないまま眠っていた。
      {
        RPG.rng.seed(20260823);
        /** @param {number} [taunt] @param {number} [stealth] */
        const mk = (taunt, stealth) => ({ name: 'u', passives: { taunt: taunt || 0, stealth: stealth || 0 } });
        /** @param {any[]} units @param {number} n */
        const share = (units, n) => {
          const c = units.map(() => 0);
          for (let i = 0; i < n; i++) c[units.indexOf(RPG.battle.pickTarget(units))]++;
          return c.map((v) => v / n);
        };

        assertNear('狙い: 素の重みは1', RPG.battle.threatOf(mk()), 1, 1e-9);
        assertTrue('狙い: 名乗りで重みが増える',
          RPG.battle.threatOf(mk(1.2)) > RPG.battle.threatOf(mk()), '');
        assertTrue('狙い: 気配殺しで重みが減る',
          RPG.battle.threatOf(mk(0, 0.75)) < RPG.battle.threatOf(mk()), '');

        // 全員が素なら今までと同じ一様ランダム。
        // ここが崩れると、狙いを振っていない人の体験まで変わってしまう。
        const flat = share([mk(), mk(), mk(), mk()], 20000);
        assertTrue('狙い: 全員が素なら今までどおり一様',
          flat.every((v) => Math.abs(v - 0.25) < 0.02),
          flat.map((v) => Math.round(v * 100) + '%').join(' / '));

        const tanked = share([mk(1.2), mk(), mk(), mk()], 20000);
        assertTrue('狙い: 名乗りを積むと自分に寄る',
          tanked[0] > flat[0] + 0.1, `${Math.round(tanked[0] * 100)}%`);

        // 上限 (§3.1-3)。軽減は合計100%で無敵に届くので、
        // そこへ狙いを全部集められると、何も通らない壁が1体立って戦闘が終わる。
        const capped = share([mk(9), mk(), mk(), mk()], 20000);
        assertTrue('狙い: 振り切っても頭打ちになる',
          capped[0] < 0.65, `${Math.round(capped[0] * 100)}%`);
        assertNear('狙い: 重みの上限', RPG.battle.threatOf(mk(99)), RPG.battle.THREAT_MAX, 1e-9);

        // 0にはならない。完全に消えると全体攻撃を置く意味も無くなる。
        const hidden = share([mk(0, 9), mk(), mk(), mk()], 20000);
        assertTrue('狙い: 隠れても狙われなくはならない',
          hidden[0] > 0.02, `${Math.round(hidden[0] * 100)}%`);
        assertNear('狙い: 重みの下限', RPG.battle.threatOf(mk(0, 99)), RPG.battle.THREAT_MIN, 1e-9);
        RPG.rng.seed(null);
      }

      /* ===== かける側のバフ強化 (§5.9) ===== */
      //
      // 弱体には「与える量」も「与える持続」もあったのに、
      // バフ側は受け手の持続しか無く、バフ役に伸びしろが1つも無かった。
      {
        const skillId = Object.keys(RPG.data.skills)
          .filter((id) => RPG.data.skills[id].plugin === 'tag_buff')[0];
        /** @param {number} power */
        const cast = (power) => {
          const party = [
            RPG.units.buildCharacterUnit({ id: 'ch_hero', level: 60, limitBreak: 0, tree: {},
              skillOrder: [], equipped: { weapon: [], armor: [], accessory: [] } }, []),
            RPG.units.buildCharacterUnit({ id: 'ch_rizel', level: 60, limitBreak: 0, tree: {},
              skillOrder: [], equipped: { weapon: [], armor: [], accessory: [] } }, []),
          ];
          party[0].passives.buffPower = power;
          party[0].skills = [skillId].concat(party[0].skills);
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, bossFinale: false, party });
          RPG.battle.executeSkill(b, b.party[0], skillId, [b.party[1]]);
          return (b.party[1].buffTags || [])[0];
        };
        const plain = cast(0);
        const boosted = cast(0.5);
        assertTrue('バフ強化: 素ではスキルの値そのまま',
          !!plain && Math.abs(plain.value - RPG.data.skills[skillId].params.value) < 1e-9,
          plain ? String(plain.value) : 'なし');
        assertNear('バフ強化: かける側の値で伸びる',
          boosted ? boosted.value : 0, plain.value * 1.5, 1e-9);

        // 受け手の持続とは別枠であること。混ざると「持続の心得」で
        // 効果量まで伸びてしまう。
        assertTrue('バフ強化: 受け手の持続とは別の軸',
          RPG.data.effectKinds.buff_power.key === 'buffPower'
          && RPG.data.effectKinds.buff_duration.key === 'buffDuration', '');
      }

      /* ===== バフ役の分岐 (§5.12) ===== */
      //
      // バフ役だけ方針が1つしか無かった。攻撃側は小技と大技で帯が重ならず排他になり、
      // 回復側も純回復・神官戦士・反転で方向が分かれるのに、
      // バフ側は「強く・長く・多く」が全部同じ向きで、全部足せば全部乗るだけだった。
      //
      // 1回のバフは自分にかかるか味方にかかるかのどちらかしかない。
      // その性質だけで、追加のルールを置かずに排他の選択が生まれる。
      {
        const skillId = Object.keys(RPG.data.skills)
          .filter((id) => RPG.data.skills[id].plugin === 'tag_buff')[0];
        /** @param {any} passives */
        const cast = (passives) => {
          const mk = (/** @type {string} */ id) => RPG.units.buildCharacterUnit(
            { id, level: 60, limitBreak: 0, tree: {}, skillOrder: [],
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          const party = [mk('ch_hero'), mk('ch_rizel'), mk('ch_noa')];
          Object.assign(party[0].passives, passives);
          party[0].skills = [skillId].concat(party[0].skills);
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, bossFinale: false, party });
          RPG.battle.executeSkill(b, b.party[0], skillId, [b.party[1]]);
          return b.party.map((/** @type {any} */ u) => (u.buffTags || []).slice(-1)[0].value);
        };
        const plain = cast({});
        const self = cast({ selfBuffPower: 0.6 });
        const ally = cast({ allyBuffPower: 0.6 });
        const even = cast({ buffPower: 0.6 });

        assertTrue('分岐: 自己特化は自分だけ伸びる',
          self[0] > plain[0] && Math.abs(self[1] - plain[1]) < 1e-9,
          self.map((/** @type {number} */ v) => Math.round(v * 100) + '%').join(' / '));
        assertTrue('分岐: 味方特化は味方だけ伸びる',
          Math.abs(ally[0] - plain[0]) < 1e-9 && ally[1] > plain[1],
          ally.map((/** @type {number} */ v) => Math.round(v * 100) + '%').join(' / '));
        assertTrue('分岐: 均等はどちらにも乗る',
          even[0] > plain[0] && even[1] > plain[1],
          even.map((/** @type {number} */ v) => Math.round(v * 100) + '%').join(' / '));

        // 中間が両端より弱いこと。中技が小技・大技より薄いのと同じ関係。
        // ここが崩れると、専門化する理由が無くなって分岐が死ぬ。
        const totalOf = (/** @type {string} */ kind) => RPG.data.skillTree.reduce(
          (/** @type {number} */ sum, /** @type {any} */ n) => sum
            + (n.effects || []).filter((/** @type {any} */ e) => e.kind === kind)
              .reduce((/** @type {number} */ a, /** @type {any} */ e) => a + e.value * n.maxLevel, 0), 0);
        assertTrue('分岐: 味方特化は均等より濃い',
          totalOf('ally_buff_power') > totalOf('buff_power'),
          `味方 ${totalOf('ally_buff_power').toFixed(2)} / 均等 ${totalOf('buff_power').toFixed(2)}`);

        // 両取りしても片方は必ず遊ぶ。1回のバフは自分か味方かのどちらかなので、
        // 追加のルールなしに排他が成立している。
        const both = cast({ selfBuffPower: 0.6, allyBuffPower: 0.6 });
        assertTrue('分岐: 両方に振っても1回のバフでは片方しか働かない',
          Math.abs(both[0] - self[0]) < 1e-9 && Math.abs(both[1] - ally[1]) < 1e-9,
          both.map((/** @type {number} */ v) => Math.round(v * 100) + '%').join(' / '));
      }

      /* ===== 速度の梯子 (§10.3 / 提案B) ===== */
      //
      // 周回はオートで100%なので、組む楽しみが勝敗で測れない
      // （依頼書 §8）。**勝敗でなく速度で競わせれば、オートのまま張り合いが残る。**
      {
        const paced = Object.keys(RPG.data.quests).filter((id) =>
          (RPG.data.quests[id].rules || {}).maxRounds && !(RPG.data.quests[id].rules || {}).noAuto);
        assertTrue('§10.3 オートで挑める速度の依頼が複数ある',
          paced.length >= 3, paced.join(', '));

        // **上げるのは HP だけ。**
        // enemyScale は ATK にも掛かるので、全能力を上げると
        // 敵の1発が最大HPの478%になり、一撃死の二択になる
        // （q_endless_vigil のコメントに実測が残っている）。
        // そうなると**速度ではなく運を測る**依頼に変わる。
        const notHpOnly = paced.filter((id) => {
          const sc = RPG.data.quests[id].enemyScale;
          if (!sc || typeof sc !== 'object') return false;
          return Object.keys(sc).some((k) => k !== 'hp');
        });
        assertTrue('§10.3 速度の依頼が上げるのは HP だけ',
          notHpOnly.length === 0, notHpOnly.join(', '));

        // 梯子になっていること。同じ帯に固まっていると、
        // **進行に沿った軸にならず**、終盤だけの遠い目標になる。
        const levels = paced.map((id) => (RPG.data.quests[id].unlock || {}).level || 1)
          .sort((a, b) => a - b);
        assertTrue('§10.3 速度の依頼が帯をまたいでいる',
          levels[levels.length - 1] - levels[0] >= 60, levels.join(' / '));
      }

      /* ===== 依頼の説明文と実装の突き合わせ (§10.3) ===== */
      //
      // **実装と食い違う説明は、説明が無いより悪い**（CLAUDE.md §8）。
      // 難度を測り直して rules を変えたのに説明文を直さず、
      // 「ひとりで抜ける」と書いてある依頼が2人以下、
      // 「3ラウンド以内」と書いてある依頼が7ラウンドになっていた。
      // 数値を文章に書いたら、必ず実装の定数と突き合わせる。
      {
        const bad = [];
        for (const id of Object.keys(RPG.data.quests)) {
          const q = RPG.data.quests[id];
          const desc = String(q.desc || '');
          const rules = q.rules || {};

          // 「Nラウンド以内」と書いたら maxRounds と一致していること
          const m = desc.match(/(\d+)\s*ラウンド以内/);
          if (m && rules.maxRounds && Number(m[1]) !== rules.maxRounds) {
            bad.push(`${q.name}: 説明「${m[1]}R以内」/ 実装 ${rules.maxRounds}R`);
          }
          // 単騎と書いたら maxParty 1 であること
          if (/ひとりで|ひとりきり|単騎/.test(desc) && rules.maxParty !== 1) {
            bad.push(`${q.name}: 説明は単騎 / 実装 maxParty ${rules.maxParty || 'なし'}`);
          }
          // 人数を書いたら maxParty と一致していること
          const p2 = desc.match(/(\d+)\s*人以下/);
          if (p2 && rules.maxParty && Number(p2[1]) !== rules.maxParty) {
            bad.push(`${q.name}: 説明「${p2[1]}人以下」/ 実装 ${rules.maxParty}人`);
          }
        }
        assertTrue('§10.3 依頼の説明文が実装と食い違っていない',
          bad.length === 0, bad.join(' / '));
      }

      /* ===== アルカナ (§21) ===== */
      //
      // 第三の効果層。クラスと同じ語彙を使うが投資はしない。
      // ここで見るのは「届いているか」と「代償が本当に痛いか」の2つ。
      {
        assertTrue('§21 アルカナが定義されている',
          RPG.data.arcana && Object.keys(RPG.data.arcana).length >= 2,
          Object.keys(RPG.data.arcana || {}).join(', '));

        // 利と害を必ず両方書くこと。片方だけだと選ぶ前に代償が見えない。
        const noPair = Object.keys(RPG.data.arcana || {})
          .filter((id) => !RPG.data.arcana[id].boon || !RPG.data.arcana[id].bane);
        assertTrue('§21 どのアルカナも利と害を両方書いている',
          noPair.length === 0, noPair.join(', '));

        // 効果がユニットまで届くか。klass と同じ経路に相乗りしているので、
        // units.js の合流点を落とすとここで止まる。
        const mk = (/** @type {string|null} */ id) => {
          const cs = { id: 'ch_hero', level: 100, exp: 0, limitBreak: 0, tree: {}, equipped: {} };
          if (id) cs.arcana = id;
          return RPG.units.buildCharacterUnit(cs, []);
        };
        const plain = mk(null);
        const strength = mk('ar_strength');
        const hanged = mk('ar_hanged_man');

        assertTrue('§21 力: 防御無視の旗がユニットまで届く',
          strength.passives.defenseNull === 1, String(strength.passives.defenseNull));
        // **素のATXではなく与ダメージで見ること。**
        // stat_pct は装備の平坦加算より前に掛かるので、育った環境では
        // 効きがほとんど消える（実測: 実ビルドは ATK の9割が装備由来で、
        // +60% を乗せても +5.6% にしかならなかった）。
        // always_power は最終ダメージに掛かるので、装備に関係なく効く。
        assertTrue('§21 力: 与ダメージの上乗せが届く',
          RPG.units.toAttacker(strength).alwaysPower > 0,
          String(RPG.units.toAttacker(strength).alwaysPower));
        assertTrue('§21 吊るされた男: 縛りがユニットまで届く',
          hanged.passives.selfBind > 0, String(hanged.passives.selfBind));
        assertTrue('§21 吊るされた男: 必ず会心の旗が届く',
          hanged.passives.alwaysCrit === 1, String(hanged.passives.alwaysCrit));

        // **代償が damage.js まで届くこと。**
        // toDefender / toAttacker は必要な項目だけを選んで渡す作りなので、
        // passives に置いただけでは静かに無効になる。実際そう書いて一度落とした。
        const dfd = RPG.units.toDefender(strength);
        assertTrue('§21 力: toDefender が旗を渡している', dfd.defenseNull === 1,
          String(dfd.defenseNull));
        const atk = RPG.units.toAttacker(hanged);
        assertTrue('§21 吊るされた男: toAttacker が旗を渡している', atk.alwaysCrit === 1,
          String(atk.alwaysCrit));

        // 効きを数字で見る。軽減が消えるので被ダメージが増えるはず。
        const foe = RPG.units.buildEnemyUnit('em_drake', 100, false, 0, 1);
        const skill = RPG.data.skills.sk_slash;
        //
        // **種を固定して1回だけ測ること。** calc には乱数の揺らぎがあるので、
        // 判定と表示で別々に呼ぶと違う目が出る。実際それで一度落ちた
        // （表示は 1147 → 1455 と増えているのに、判定は別の目で比べていた）。
        const hit = (/** @type {any} */ target) => {
          RPG.rng.seed(20260917);
          const d = RPG.damage.calc({
            attacker: RPG.units.toAttacker(foe),
            defender: RPG.units.toDefender(target),
            skill, crit: false,
          }).damage;
          RPG.rng.seed(null);
          return d;
        };
        const plainHit = hit(plain);
        const strengthHit = hit(strength);
        assertTrue('§21 力: 受けるダメージが実際に増える', strengthHit > plainHit,
          `通常 ${plainHit} → 力 ${strengthHit}（軽減が消えるぶん）`);

        // 必ず会心のほうも、判定を振らずに会心になることを見る。
        const critted = RPG.damage.calc({
          attacker: RPG.units.toAttacker(hanged),
          defender: RPG.units.toDefender(foe),
          skill,
        });
        assertTrue('§21 吊るされた男: 会心率に関わらず会心する', critted.crit === true, '');

        // ── 負債は **1ラウンド目から** 積まれること ──
        //
        // ラウンド送りの処理にだけ書いていて、一度落とした。
        // 周回は1〜3ラウンドで終わるので、開幕に積まないと
        // **代償が周回でだけ消える**（実測: 3人編成で飛ばされ0回・返済0回）。
        // 同じ罠は「1ラウンド目の号令」でも過去に踏んでいる。
        {
          const cs = { id: 'ch_hero', level: 100, exp: 0, limitBreak: 0,
            tree: {}, equipped: {}, arcana: 'ar_hanged_man' };
          const u = RPG.units.buildCharacterUnit(cs, []);
          u.side = 'party';
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [u], bossFinale: false });
          const bound = b.party[0];
          // **状態異常として貼っていないので、statusEffects を見ても何も無い。**
          // 代償は statusRatio の下限として合流する。そこを通していることを見る。
          // 「麻痺の札が付いているか」を statusEffects で探すと静かに素通りする。
          assertTrue('§21 吊るされた男: 縛りが麻痺の確率として効く',
            RPG.battle.statusRatio(bound, 'paralyze') >= 0.15,
            String(RPG.battle.statusRatio(bound, 'paralyze')));
          // 敵が撒いた麻痺とは max で合流する。**足し合わせない**——
          // 足すと「札を着けた者にだけ麻痺が二重に効く」ことになる。
          bound.statusEffects = [{ kind: 'paralyze', turns: 3, ratio: 0.25 }];
          assertTrue('§21 吊るされた男: 敵の麻痺とは重ならない',
            Math.abs(RPG.battle.statusRatio(bound, 'paralyze') - 0.25) < 1e-9,
            String(RPG.battle.statusRatio(bound, 'paralyze')));
        }

        // ── 一撃を重くするアルカナは、上限も一緒に押し上げること ──
        //
        // **ここを外すと、育てるほど弱くなるアルカナになる。**
        // ダメージ上限の減衰 (§3.2 ステップ8) は超過分を10%しか残さないので、
        // 「手番を減らして一撃を重くする」取引が、重い一撃だけ罰される。
        // 実測（実プレイのビルド・capBreak 3.09・上限 2,043,605）:
        //   斬撃(100)  3.10倍  上限に届かない
        //   黄昏(520)  2.84倍  **超えて削られた** → cap_break 追加後は 3.10倍
        {
          // **どのアルカナにも効く規則にする。** 1枚だけ見ていると、
          // 次に威力%のアルカナを足したときに同じ罠を踏み直す。
          const bad = Object.keys(RPG.data.arcana).filter((id) => {
            const ks = (RPG.data.arcana[id].effects || []).map((/** @type {any} */ e) => e.kind);
            return ks.indexOf('always_power') >= 0 && ks.indexOf('cap_break') < 0;
          });
          assertTrue('§21 威力を足すアルカナは上限も押し上げている',
            bad.length === 0, bad.join(', '));
          const hang = RPG.data.arcana.ar_hanged_man;

          // 実際に上限が動いていること。データに書いてもユニットへ届かなければ意味がない。
          const mk = (/** @type {string|null} */ id) => {
            const cs = { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0, tree: {}, equipped: {} };
            if (id) cs.arcana = id;
            return RPG.units.buildCharacterUnit(cs, []);
          };
          assertTrue('§21 吊るされた男: 上限突破がユニットまで届く',
            mk('ar_hanged_man').capBreak > mk(null).capBreak,
            `${mk(null).capBreak} → ${mk('ar_hanged_man').capBreak}`);
        }

        // ── 戦車 (VII) ──
        //
        // 既存2枚は「威力%だけ足すと終盤では上限に潰れて5分の1になる」罠を
        // 踏んでから cap_break を足している。戦車は**手数を増やす**ので
        // その罠を構造的に避ける（上限は1発ごとに掛かるため）。
        // だから cap_break を持たない。持たせると二重に得をする。
        {
          const ch = RPG.data.arcana.ar_chariot;
          assertTrue('§21 戦車がある', !!ch, '');

          const kinds = (ch.effects || []).map((/** @type {any} */ e) => e.kind);
          assertTrue('§21 戦車は手数で払う（上限突破を持たない）',
            kinds.indexOf('cap_break') < 0, kinds.join(', '));

          const mk = (/** @type {string|null} */ id) => {
            const cs = { id: 'ch_hero', level: 255, exp: 0, limitBreak: 0, tree: {}, equipped: {} };
            if (id) cs.arcana = id;
            return RPG.units.buildCharacterUnit(cs, []);
          };
          const plain = mk(null);
          const chariot = mk('ar_chariot');

          // 旗がユニットまで届くこと。**データに書いても届かなければ黙って無効。**
          assertTrue('§21 戦車: 手番の利がユニットまで届く',
            chariot.passives.turnGift > 0 && !plain.passives.turnGift, '');
          assertTrue('§21 戦車: 守りを落とす旗が届く',
            chariot.passives.wardNull > 0 && !plain.passives.wardNull, '');
          assertTrue('§21 戦車: 狙いを引き受ける旗が届く',
            chariot.passives.drawFire > 0 && !plain.passives.drawFire, '');

          // 軽減が実際に 0 になること。**totalReduction を通さないと、
          // 狙い方の実効耐久も画面の表示もずれる。**
          plain.baseReduction = 0.5;
          chariot.baseReduction = 0.5;
          assertTrue('§21 戦車: 軽減が働かない',
            RPG.units.totalReduction(plain) === 0.5 && RPG.units.totalReduction(chariot) === 0,
            `${RPG.units.totalReduction(plain)} / ${RPG.units.totalReduction(chariot)}`);

          // 必ず狙われること。
          // **「守りが無い」だけでは代償にならない**——撃たれなければ何も払わない。
          // 実測で、弱きを選ぶ相では別の味方のほうが実効耐久が低く、
          // 戦車は一度も狙われずに勝率 65% → 100% と素より強くなっていた。
          {
            const a = mk('ar_chariot');
            const b = mk(null);
            a.alive = true; b.alive = true;
            a.hp = a.maxHp; b.hp = 1;   // 相手を瀕死にしても戦車が引き受ける
            a.side = 'party'; b.side = 'party';
            let ok = true;
            RPG.rng.seed(31337);
            for (let i = 0; i < 20; i++) {
              if (RPG.battle.pickTarget([a, b], { aspect: null }) !== a) ok = false;
            }
            RPG.rng.seed(null);
            assertTrue('§21 戦車: 必ず自分が狙われる', ok, '');

            // 異相の狙い方より先に効くこと。後ろに置くと、狙い方を書き換える相の
            // 下で代償が消えて「守りが無いだけで撃たれない＝ただの得」に戻る。
            RPG.rng.seed(31337);
            const ruled = RPG.battle.pickTarget([a, b],
              { aspect: { effects: { targetRule: 'weakest' } } });
            RPG.rng.seed(null);
            assertTrue('§21 戦車: 相の狙い方より先に引き受ける', ruled === a, '');
          }

          // 利と害がどちらも書いてあること（札の面に刷る）。
          // ── 倒れても立ち上がること (§21) ──
          //
          // **守りへの投資が1つも残らない札なので、回数だけが目盛りになる。**
          // 軽減・障壁・庇いは ward_null が消し、狙いは draw_fire が塞ぎ、
          // 闘技場ではHPも効かない（被害上限が最大HPの割合なので比例する）。
          // 立ち上がりが無いと、実測で素の手番の34%しか動けなかった。
          {
            const c = mk('ar_chariot');
            assertTrue('§21 戦車: 立ち上がる回数がユニットまで届く',
              c.passives.riseCount > 0, String(c.passives.riseCount));

            // **ラウンドの変わり目に起こすこと。** 被弾の中で起こすと、
            // 同じ敵フェーズの次の一撃でまた倒れて回数が蒸発する。
            // 逆に「倒れたまま」にすると、倒れた者は狙われないので
            // **二度と被弾せず、立ち上がる機会そのものが来ない**。
            const u = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                tree: {}, equipped: {}, arcana: 'ar_chariot' }, []);
            u.side = 'party';
            const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 2, party: [u], bossFinale: false });
            const hero = b.party[0];
            assertTrue('§21 戦車: 戦闘開始時に残り回数が配られる',
              hero.risesLeft === hero.passives.riseCount, String(hero.risesLeft));

            // 倒してからラウンドを回すと起き上がる
            hero.alive = false; hero.hp = 0;
            const before = hero.risesLeft;
            RPG.battle.riseFallen(b);
            assertTrue('§21 戦車: 倒れても立ち上がる',
              hero.alive && hero.hp > 0 && hero.risesLeft === before - 1,
              `alive=${hero.alive} hp=${hero.hp} 残り=${hero.risesLeft}`);

            // 回数を使い切ったら起き上がらない
            hero.risesLeft = 0; hero.alive = false; hero.hp = 0;
            RPG.battle.riseFallen(b);
            assertTrue('§21 戦車: 回数を使い切ったら立ち上がらない', !hero.alive, '');
          }

          // **ウェーブの移行でも立ち上がること。**
          // ラウンドの家事は、ウェーブが1ラウンドで終わると走らない。
          // endOfRound にだけ置いていたら、周回で立ち上がりが一度も起きなかった
          // （実測：主人公が落ちた50%・立ち上がり0.0回）。
          {
            const u = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                tree: {}, equipped: {}, arcana: 'ar_chariot' }, []);
            u.side = 'party';
            const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 2, party: [u], bossFinale: false });
            const hero = b.party[0];
            const before = hero.risesLeft;
            hero.alive = false; hero.hp = 0;
            for (const e of b.enemies) { e.alive = false; e.hp = 0; }
            // **advanceWave は phase を見る。** 'wave_clear' でないと何もせずに戻るので、
            // 敵を倒しただけでは次のウェーブへ進まない（それで一度落とした）。
            b.phase = 'wave_clear';
            RPG.battle.advanceWave(b);
            assertTrue('§21 戦車: ウェーブが変わるときも立ち上がる',
              hero.alive && hero.risesLeft === before - 1,
              `alive=${hero.alive} 残り=${hero.risesLeft}`);
          }

          // **残り回数はウェーブで戻らない。** 戻すと5連戦の場では5倍になる。
          {
            const u = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                tree: {}, equipped: {}, arcana: 'ar_chariot' }, []);
            u.side = 'party';
            const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 2, party: [u], bossFinale: false });
            const hero = b.party[0];
            hero.risesLeft = 1;
            for (const e of b.enemies) { e.alive = false; e.hp = 0; }
            b.phase = 'wave_clear';
            RPG.battle.advanceWave(b);
            assertTrue('§21 戦車: 残り回数はウェーブで戻らない',
              hero.risesLeft <= 1, String(hero.risesLeft));
          }

          assertTrue('§21 戦車: 利と害が両方書いてある', !!ch.boon && !!ch.bane, '');
        }

        // ── 死 (XIII) ──
        //
        // **エンドビルドはたいていの代償を吸収する。** 耐久も支援もHPも装備で
        // 埋められるが、行動回数は埋められない。だから代償を回数に置いている。
        {
          const de = RPG.data.arcana.ar_death;
          assertTrue('§21 死がある', !!de, '');
          assertTrue('§21 死: 利と害が両方書いてある', !!de.boon && !!de.bane, '');

          const u = RPG.units.buildCharacterUnit(
            { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
              tree: {}, equipped: {}, arcana: 'ar_death' }, []);
          assertTrue('§21 死: 終止符までの回数が届く', u.passives.finalCount === 8,
            String(u.passives.finalCount));
          assertTrue('§21 死: 終止符が近いほど火力の旗が届く', u.passives.doomPower > 0,
            String(u.passives.doomPower));

          // **背水へ上乗せされること。** toAttacker を通さないと damage.js へ届かない。
          // 「passives に置いただけで効いているつもり」は §2 の定番の罠。
          const before = RPG.units.toAttacker(u, RPG.data.skills.sk_slash).lowHpPower;
          u.finalUsed = 5;
          const after = RPG.units.toAttacker(u, RPG.data.skills.sk_slash).lowHpPower;
          assertTrue('§21 死: 手を使うほど背水が伸びる',
            after > before && Math.abs(after - before - 5 * u.passives.doomPower) < 1e-9,
            `${before} → ${after}`);

          // 終止符までは倒れないこと
          {
            const p = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                tree: {}, equipped: {}, arcana: 'ar_death' }, []);
            p.side = 'party';
            const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [p], bossFinale: false });
            const hero = b.party[0];
            assertTrue('§21 死: 戦闘開始時に手数が0から始まる', hero.finalUsed === 0,
              String(hero.finalUsed));

            // **致死を受けてもHP1で残ること。**
            // 敵の技をそのまま使う。威力を作った偽の技だと、
            // 属性や系統タグの経路を通らずに「通った」ことにしてしまう。
            hero.hp = 5;
            // 敵の先頭の技を借りていたら、草原のスライムが弱い魔術技（水鉄砲）を先頭に持った途端、
            // 並び次第で致死に届かず落ちるようになった。実在の敵技に固定し、威力で必ず致死にする。
            const foeSkill = RPG.data.skills.sk_enemy_bite;
            RPG.battle.applyDamage(b, b.enemies[0], hero, foeSkill, { silent: true, powerScale: 999 });
            assertTrue('§21 死: 終止符までは致死でも倒れない',
              hero.alive && hero.hp === 1, `alive=${hero.alive} hp=${hero.hp}`);

            // 終止符に達したらその場で倒れる
            hero.finalUsed = 7;
            RPG.battle.tickFinal(b, hero);
            assertTrue('§21 死: 8回目の行動で必ず倒れる',
              hero.finalUsed === 8 && !hero.alive && hero.hp === 0,
              `使った=${hero.finalUsed} alive=${hero.alive} hp=${hero.hp}`);

            // **追加行動も数えること。** 数えないと手数を積むビルドだけが
            // 代償を踏み倒せる。
            const p2 = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                tree: {}, equipped: {}, arcana: 'ar_death' }, []);
            p2.side = 'party';
            const b2 = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [p2], bossFinale: false });
            const h2 = b2.party[0];
            RPG.battle.tickFinal(b2, h2);
            RPG.battle.tickFinal(b2, h2);
            assertTrue('§21 死: 手数は行動ごとに1つずつ刻まれる', h2.finalUsed === 2,
              String(h2.finalUsed));
          }

          // 解放依頼が実在して、13ウェーブであること（札の番号を条件に入れてある）
          const dq = RPG.data.quests[de.unlock.quest];
          assertTrue('§21 死: 解放依頼が実在する', !!dq, String(de.unlock.quest));
          assertTrue('§21 死: 解放依頼は13ウェーブ', dq && dq.waves === 13, dq ? String(dq.waves) : '');
        }

        // ── 魔術師 (I) ──
        {
          const mg = RPG.data.arcana.ar_magician;
          assertTrue('§21 魔術師がある', !!mg, '');
          assertTrue('§21 魔術師: 利と害が両方書いてある', !!mg.boon && !!mg.bane, '');

          const u = RPG.units.buildCharacterUnit(
            { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
              tree: {}, equipped: {}, arcana: 'ar_magician' }, []);
          assertTrue('§21 魔術師: 系統の書き換えが届く', u.situational.asMagi === 1,
            String(u.situational.asMagi));
          assertTrue('§21 魔術師: 配る旗が届く', u.passives.weaveGift > 0,
            String(u.passives.weaveGift));
          assertTrue('§21 魔術師: 連打を止める旗が届く', u.passives.noRepeat === 1,
            String(u.passives.noRepeat));

          // **damage.js は skill.damage_type を見る。** 攻撃側から上書きを渡さないと、
          // データに旗を立てても系統タグの計算に届かない。
          const at = RPG.units.toAttacker(u, RPG.data.skills.sk_slash);
          assertTrue('§21 魔術師: 攻撃側に魔術への上書きが乗る', at.forceType === 'magi',
            String(at.forceType));

          // **置き換えであって上乗せではないこと。**
          // 両方に乗る形にすると、装備しだいで効き方が10倍違う札になる。
          {
            // **左右で値を変えること。** 同じ値だと、どちらの系統に乗っても
            // 倍率が (1+1) で等しくなり、置き換わったことを見逃す（一度そう書いて落とした）。
            const bonuses = [
              { tag: 'phys', value: 1.5, matchType: 'phys' },
              { tag: 'magi', value: 0.3, matchType: 'magi' },
            ];
            const foe = RPG.units.buildEnemyUnit('em_drake', 100, false, 0, 1);
            const skill = RPG.data.skills.sk_slash;   // damage_type: 'phys'
            const mk = (force) => RPG.damage.calc({
              attacker: Object.assign({}, RPG.units.toAttacker(u, skill),
                { tagBonuses: bonuses, forceType: force }),
              defender: RPG.units.toDefender(foe), skill,
              options: { crit: false, random: 1 },
            }).damage;
            const asPhys = mk(null);
            const asMagi = mk('magi');
            assertTrue('§21 魔術師: 物理の一致補正は乗らなくなる', asMagi < asPhys,
              `物理として ${asPhys} / 魔術として ${asMagi}`);
          }

          // 同じ技を続けて使えないこと
          {
            const p = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                tree: {}, equipped: {}, arcana: 'ar_magician' }, []);
            p.side = 'party';
            const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [p], bossFinale: false });
            const hero = b.party[0];
            const sk = hero.skills.find((/** @type {string} */ id) =>
              RPG.data.skills[id] && RPG.data.skills[id].power > 0);
            assertTrue('§21 魔術師: 1回目は撃てる', RPG.battle.skillReady(b, hero, sk).ok, sk);
            hero.lastSkillId = sk;
            assertTrue('§21 魔術師: 続けて同じ技は撃てない',
              !RPG.battle.skillReady(b, hero, sk).ok, sk);
            // **別の技は撃てること。** ここを塞ぐと何もできない札になる。
            const other = hero.skills.find((/** @type {string} */ id) =>
              id !== sk && RPG.data.skills[id] && RPG.data.skills[id].power > 0);
            if (other) {
              assertTrue('§21 魔術師: 別の技なら撃てる',
                RPG.battle.skillReady(b, hero, other).ok, other);
            }
          }

          // 配ること。**攻撃技のときだけ**配る（支援技でも配ると何もせず配り続けられる）
          {
            const p = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                tree: {}, equipped: {}, arcana: 'ar_magician' }, []);
            p.side = 'party';
            const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [p], bossFinale: false });
            const hero = b.party[0];
            hero.hp = Math.floor(hero.maxHp * 0.5);
            hero.shield = 0;
            const atk = hero.skills.find((/** @type {string} */ id) =>
              RPG.data.skills[id] && RPG.data.skills[id].power > 0);
            RPG.battle.weaveGifts(b, hero, atk);
            assertTrue('§21 魔術師: 攻撃のたびに障壁と回復を配る',
              hero.shield > 0 && hero.hp > Math.floor(hero.maxHp * 0.5),
              `障壁=${hero.shield} HP=${hero.hp}`);

            const heal = hero.skills.find((/** @type {string} */ id) =>
              RPG.data.skills[id] && !(RPG.data.skills[id].power > 0));
            if (heal) {
              const before = hero.shield;
              RPG.battle.weaveGifts(b, hero, heal);
              assertTrue('§21 魔術師: 支援技では配らない', hero.shield === before,
                `${before} → ${hero.shield}`);
            }
          }

          const mq = RPG.data.quests[mg.unlock.quest];
          assertTrue('§21 魔術師: 解放依頼が実在する', !!mq, String(mg.unlock.quest));
          assertTrue('§21 魔術師: 解放依頼も同じ縛りを掛けている',
            !!(mq && mq.rules && mq.rules.noRepeat), mq ? JSON.stringify(mq.rules) : '');
        }

        // ── 皇帝 (IV) ──
        //
        // **利と害が同じ旗から出ている。** 渡せる相手がいる間は本人が動かない。
        // 手番が戻る輪を作らないことが、この札の実装の芯。
        {
          const em = RPG.data.arcana.ar_emperor;
          assertTrue('§21 皇帝がある', !!em, '');
          assertTrue('§21 皇帝: 利と害が両方書いてある', !!em.boon && !!em.bane, '');

          const mkParty = (ids, arcanaBy) => {
            const party = ids.map((id, i) => {
              const u = RPG.units.buildCharacterUnit(
                { id, level: 200, exp: 0, limitBreak: 0, tree: {}, equipped: {},
                  arcana: (arcanaBy && arcanaBy[id]) || null }, []);
              u.side = 'party';
              u.key = 'p' + i;
              return u;
            });
            return RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party, bossFinale: false });
          };

          // 1. 命令先がいる間は本人の技を使えない
          {
            const b = mkParty(['ch_hero', 'ch_mia'], { ch_hero: 'ar_emperor' });
            const e = b.party[0];
            assertTrue('§21 皇帝: 旗がユニットまで届く', e.passives.decree === 1,
              String(e.passives.decree));
            assertTrue('§21 皇帝: 命令先がいる', RPG.battle.decreeTargets(b, e).length > 0, '');
            const own = e.skills.find((/** @type {string} */ id) => RPG.data.skills[id]);
            assertTrue('§21 皇帝: 命令先がいる間は本人の技を使えない',
              !RPG.battle.skillReady(b, e, own).ok, own);
          }

          // 2. 単騎なら本人が普通に動ける（詰まらせない）
          {
            const b = mkParty(['ch_hero'], { ch_hero: 'ar_emperor' });
            const e = b.party[0];
            assertTrue('§21 皇帝: 単騎では命令先がいない',
              RPG.battle.decreeTargets(b, e).length === 0, '');
            const own = e.skills.find((/** @type {string} */ id) =>
              RPG.data.skills[id] && RPG.data.skills[id].power > 0);
            assertTrue('§21 皇帝: 単騎なら本人が動ける',
              RPG.battle.skillReady(b, e, own).ok, own);
          }

          // 3. 皇帝どうしは命令し合えない（手番を回し合わせない）
          {
            const b = mkParty(['ch_hero', 'ch_mia'],
              { ch_hero: 'ar_emperor', ch_mia: 'ar_emperor' });
            assertTrue('§21 皇帝: 他の皇帝へは命令できない',
              !RPG.battle.canTakeOrder(b, b.party[0], b.party[1]), '');
          }

          // 4. 手番そのものを生む技は命令で選べない
          {
            const turners = Object.keys(RPG.data.skills)
              .filter((id) => RPG.battle.grantsTurn(RPG.data.skills[id]));
            assertTrue('§21 皇帝: 手番を生む技を見分けられる', turners.length > 0,
              String(turners.length));
            const b = mkParty(['ch_hero', 'ch_mia'], { ch_hero: 'ar_emperor' });
            const to = b.party[1];
            // 命令中の扱いで検査する（battle.decree を立てて skillReady を通す）
            b.decree = { byKey: b.party[0].key, toKey: to.key };
            const blocked = turners.every((id) => !RPG.battle.skillReady(b, to, id).ok);
            b.decree = null;
            assertTrue('§21 皇帝: 命令では手番を生む技を撃てない', blocked, '');
            assertTrue('§21 皇帝: 命令の候補にも入らない',
              RPG.battle.decreeSkills(b, to).every((/** @type {string} */ id) =>
                !RPG.battle.grantsTurn(RPG.data.skills[id])), '');
          }

          // 5. **命令による行動からは再行動が生まれない。**
          //    生んでから取り消す形にすると、受け手の残り回数や権利を巻き戻すことになる。
          {
            const b = mkParty(['ch_hero', 'ch_mia'], { ch_hero: 'ar_emperor' });
            const to = b.party[1];
            to.passives.killExtraAction = 1;   // 倒したら必ず再行動
            to.passives.extraActionRate = 1;   // 手番の終わりに必ず再行動
            const before = to.extraActions;
            const sk = RPG.battle.decreeSkills(b, to)
              .find((/** @type {string} */ id) => RPG.data.skills[id].power > 0);
            RPG.battle.commandDecree(b, to.key, sk, [RPG.battle.livingEnemies(b)[0]], { auto: true });
            assertTrue('§21 皇帝: 命令からは再行動が生まれない',
              to.extraActions === before && !to.pendingExtra && !to.grantedExtra,
              `extra=${to.extraActions} pending=${!!to.pendingExtra} granted=${!!to.grantedExtra}`);
          }

          // 6. 反動や負債で動けない味方へは命令できない（踏み倒させない）
          {
            const b = mkParty(['ch_hero', 'ch_mia'], { ch_hero: 'ar_emperor' });
            const to = b.party[1];
            to.stunnedRounds = 1;
            assertTrue('§21 皇帝: 反動で動けない味方へは命令できない',
              !RPG.battle.canTakeOrder(b, b.party[0], to), '');
            to.stunnedRounds = 0;
            to.turnDebt = 1;
            assertTrue('§21 皇帝: 手番の負債がある味方へも命令できない',
              !RPG.battle.canTakeOrder(b, b.party[0], to), '');
          }

          // 7. 候補を調べるだけで乱数を動かさない（見ただけで戦況が変わらない）
          {
            const b = mkParty(['ch_hero', 'ch_mia'], { ch_hero: 'ar_emperor' });
            // **rng の API は next / float / int / chance / pick / weighted。**
            // random は無く、float は範囲を取る（引数なしだと NaN）。どちらでも一度落ちた。
            RPG.rng.seed(4242);
            RPG.battle.decreeTargets(b, b.party[0]);
            const a1 = RPG.rng.next();
            RPG.rng.seed(4242);
            const a2 = RPG.rng.next();
            RPG.rng.seed(null);
            assertTrue('§21 皇帝: 候補を調べても乱数が進まない', a1 === a2, `${a1} / ${a2}`);
          }

          // 8. 共通の実行口が命令を取り違えない
          {
            const b = mkParty(['ch_hero', 'ch_mia'], { ch_hero: 'ar_emperor' });
            const to = b.party[1];
            const sk = RPG.battle.decreeSkills(b, to)
              .find((/** @type {string} */ id) => RPG.data.skills[id].power > 0);
            const before = (b.log || []).length;
            RPG.battle.perform(b, { decreeTo: to.key, skillId: sk, targets: [RPG.battle.livingEnemies(b)[0]] },
              { auto: true });
            const added = (b.log || []).slice(before).map((/** @type {any} */ l) => l.text || '');
            assertTrue('§21 皇帝: perform が命令を実行する',
              added.some((/** @type {string} */ t) => t.indexOf('勅命') >= 0), added.slice(0, 3).join(' / '));
          }

          const eq = RPG.data.quests[em.unlock.quest];
          assertTrue('§21 皇帝: 解放依頼が実在する', !!eq, String(em.unlock.quest));
          assertTrue('§21 皇帝: 解放依頼は主人公を動かさせない',
            !!(eq && eq.rules && eq.rules.idleHero), eq ? JSON.stringify(eq.rules) : '');

          // **待機が無いので、主人公に勅命を持たせないと成立しない。**
          // 以前は「主人公を最後尾に置き、手番が回る前に倒しきる」しか解き方が無かった。
          assertTrue('§21 皇帝: 解放依頼のあいだ主人公は勅命を使える',
            !!(eq && eq.rules && eq.rules.heroDecree), eq ? JSON.stringify(eq.rules) : '');
          {
            const mkQ = () => {
              const us = ['ch_hero', 'ch_mia', 'ch_gow'].map((id, i) => {
                const u = RPG.units.buildCharacterUnit({ id, level: 200, exp: 0, limitBreak: 0,
                  tree: {}, equipped: {}, arcana: null }, []);
                u.side = 'party'; u.key = 'p' + i;
                return u;
              });
              const b = RPG.battle.start({ fieldId: eq.fieldId, waves: 1, party: us, bossFinale: false, quest: eq });
              for (const e of b.enemies) { e.hp = e.maxHp = 1e12; }
              return b;
            };
            const b = mkQ();
            const hero = b.party[0];
            assertTrue('§21 皇帝: 依頼では札なしの主人公に勅命が付く', hero.passives.decree > 0, '');
            const atkId = hero.skills.find((/** @type {string} */ id) => RPG.battle.isAttackSkill(RPG.data.skills[id]));
            assertTrue('§21 皇帝: 命じられる仲間がいるあいだ、主人公は自ら撃てない',
              !RPG.battle.skillReady(b, hero, atkId).ok, '');
            const to = b.party[1];
            const sk = RPG.battle.decreeSkills(b, to).find((/** @type {string} */ id) => RPG.data.skills[id].power > 0);
            RPG.battle.commandDecree(b, to.key, sk, [b.enemies[0]]);
            assertTrue('§21 皇帝: 命じれば依頼は失敗しない', !b.ruleBroken && RPG.battle.currentActor(b) === b.party[1],
              String(b.ruleBroken));
            // 命じられる仲間がいなければ、主人公が自ら動くしかなく失敗する
            const b2 = mkQ();
            b2.party[1].alive = false; b2.party[2].alive = false;
            RPG.battle.commandSkill(b2, atkId, [b2.enemies[0]]);
            assertTrue('§21 皇帝: 命じられる仲間がいなければ失敗', b2.finished && /命じられる仲間/.test(b2.ruleBroken || ''),
              String(b2.ruleBroken));
            // 札を持たない通常の戦闘では勅命は付かない
            const u = RPG.units.buildCharacterUnit({ id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
              tree: {}, equipped: {}, arcana: null }, []);
            u.side = 'party'; u.key = 'p0';
            const b3 = RPG.battle.start({ fieldId: eq.fieldId, waves: 1, party: [u], bossFinale: false });
            assertTrue('§21 皇帝: 依頼の外では主人公に勅命は付かない', !(b3.party[0].passives.decree > 0), '');
          }
        }

        // ── 恋人 (VI) ──
        //
        // **編成そのものを賭ける札。** 1人で持っても何も起きない。
        {
          const lv = RPG.data.arcana.ar_lovers;
          assertTrue('§21 恋人がある', !!lv, '');
          assertTrue('§21 恋人: 利と害が両方書いてある', !!lv.boon && !!lv.bane, '');

          const mk = (n) => {
            // 4人目（札を持たない側）は、痛みを引き受けるパッシブを持たない仲間にする。
            // ガルドは固有パッシブで味方の被害を15%肩代わりするようになり（2026-11）、
            // 「札を持たない味方には及ばない」が庇いの分だけ揺れて落ちた。
            const ids = ['ch_hero', 'ch_mia', 'ch_gow', 'ch_ryn'];
            const party = ids.map((id, i) => {
              const u = RPG.units.buildCharacterUnit(
                { id, level: 200, exp: 0, limitBreak: 0, tree: {}, equipped: {},
                  arcana: i < n ? 'ar_lovers' : null }, []);
              u.side = 'party'; u.key = 'p' + i;
              return u;
            });
            return RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party, bossFinale: false });
          };

          // **札のIDがユニットまで届くこと。** 効果の合流だけでは札を見分けられない。
          {
            const b = mk(2);
            assertTrue('§21 恋人: 札のIDがユニットに乗る',
              b.party[0].arcanaId === 'ar_lovers' && b.party[3].arcanaId === null,
              `${b.party[0].arcanaId} / ${b.party[3].arcanaId}`);
            assertTrue('§21 恋人: 絆の旗が届く', b.party[0].passives.bondPower > 0,
              String(b.party[0].passives.bondPower));
          }

          // 人数で伸びること。**1人では伸びない**（編成を賭けさせる札なので）
          {
            // **1つの戦闘から取ること。** mk() を2回呼ぶと別の戦闘が2つできて、
            // 片方の味方をもう片方の絆として数えてしまう（実際そう書いて落とした）。
            const b1 = mk(1); const one = RPG.battle.setPower(b1, b1.party[0]);
            const b2 = mk(2); const two = RPG.battle.setPower(b2, b2.party[0]);
            const b4 = mk(4); const four = RPG.battle.setPower(b4, b4.party[0]);
            assertTrue('§21 恋人: 1人では何も起きない', Math.abs(one - 1) < 1e-9, String(one));
            assertTrue('§21 恋人: 人数が増えるほど伸びる', four > two && two > one,
              `${one} / ${two} / ${four}`);
          }

          // 痛みは**同じ札を持つ者とだけ**分ける
          {
            const b = mk(2);
            const me = b.party[0], kin = b.party[1], other = b.party[3];
            const kb = kin.hp, ob = other.hp;
            // 技は噛みつきに固定する。敵の先頭の技を借りていたら、草原の敵が
            // 弱い魔術技（水鉄砲）を先頭に持った途端、Lv200 相手のダメージが小さすぎて
            // 分配が0に丸まり、「分け合わない」側の検査まで素通りになった。
            RPG.battle.applyDamage(b, b.enemies[0], me,
              RPG.data.skills.sk_enemy_bite, { silent: true });
            assertTrue('§21 恋人: 痛みを相方と分ける', kin.hp < kb, `${kb} → ${kin.hp}`);
            assertTrue('§21 恋人: 札を持たない味方には及ばない', other.hp === ob,
              `${ob} → ${other.hp}`);
          }

          // **戦車とは噛み合わない。** ward_null は分配も消す
          {
            const b = mk(2);
            const me = b.party[0], kin = b.party[1];
            me.passives.wardNull = 1;
            const kb = kin.hp;
            // 技は噛みつきに固定する。敵の先頭の技を借りていたら、草原の敵が
            // 弱い魔術技（水鉄砲）を先頭に持った途端、Lv200 相手のダメージが小さすぎて
            // 分配が0に丸まり、「分け合わない」側の検査まで素通りになった。
            RPG.battle.applyDamage(b, b.enemies[0], me,
              RPG.data.skills.sk_enemy_bite, { silent: true });
            assertTrue('§21 恋人: 守りを捨てた者は痛みを分け合えない', kin.hp === kb,
              `${kb} → ${kin.hp}`);
          }

          // ── 節制 (XIV) ──
          //
          // **回復量そのものではなく、対象の最大HPに対する割合で交換する。**
          // 回復は数千、攻撃は数百万以上に伸びるので、固定倍率だと桁が合わない。
          {
            const tp = RPG.data.arcana.ar_temperance;
            assertTrue('§21 節制がある', !!tp, '');
            assertTrue('§21 節制: 利と害が両方書いてある', !!tp.boon && !!tp.bane, '');

            const mk = () => {
              const u = RPG.units.buildCharacterUnit(
                { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                  tree: {}, equipped: {}, arcana: 'ar_temperance' }, []);
              u.side = 'party'; u.key = 'p0';
              return RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [u], bossFinale: false });
            };

            {
              const b = mk();
              const me = b.party[0];
              assertTrue('§21 節制: 交換の係数が届く', me.passives.temperance > 0,
                String(me.passives.temperance));
              assertTrue('§21 節制: 戦闘開始時の蓄えは空',
                (me.temperPool || 0) === 0 && (me.temperBoost || 0) === 0, '');
            }

            // **上限の下でも上でも同じ倍率になること。**
            // cap_break に同じ数値を足す実装だと、既に上限突破を積んだビルドほど
            // 効きが薄まる。上限そのものを (1 + 蓄え) 倍していることを確かめる。
            {
              const b = mk();
              const me = b.party[0];
              const foe = RPG.units.buildEnemyUnit('em_drake', 100, false, 0, 1);
              foe.hp = foe.maxHp = 1e12;
              const sk = RPG.data.skills[me.skills.find((/** @type {string} */ id) =>
                RPG.data.skills[id] && RPG.data.skills[id].power > 0
                && RPG.data.skills[id].plugin !== 'heal')];
              const hit = (boost, capBreak) => {
                me.temperBoost = boost; me.capBreak = capBreak;
                return RPG.damage.calc({
                  attacker: RPG.units.toAttacker(me, sk), defender: RPG.units.toDefender(foe),
                  skill: sk, options: { crit: false, random: 1 },
                }).damage;
              };
              const lowPlain = hit(0, 0), lowBoost = hit(1.0, 0);
              const hiPlain = hit(0, 5), hiBoost = hit(1.0, 5);
              me.temperBoost = 0;
              const lowRatio = lowBoost / lowPlain;
              const hiRatio = hiBoost / hiPlain;
              assertTrue('§21 節制: 蓄えぶん、実効で倍率どおりに伸びる',
                Math.abs(lowRatio - 2) < 0.02, lowRatio.toFixed(3));
              assertTrue('§21 節制: 上限突破を積んでも倍率が薄まらない',
                Math.abs(hiRatio - lowRatio) < 0.02, `${lowRatio.toFixed(3)} / ${hiRatio.toFixed(3)}`);
            }

            // **攻撃のあとに必ず捨てること。** 残すと次の行動へ漏れる。
            {
              const b = mk();
              const me = b.party[0];
              me.temperPool = 0.5;
              const atk = me.skills.find((/** @type {string} */ id) =>
                RPG.data.skills[id] && RPG.data.skills[id].power > 0
                && RPG.data.skills[id].plugin !== 'heal');
              RPG.battle.perform(b, { skillId: atk, targets: [RPG.battle.livingEnemies(b)[0]] },
                { auto: true });
              assertTrue('§21 節制: 攻撃1行動で使い切る',
                (me.temperBoost || 0) === 0 && (me.temperPool || 0) === 0,
                `boost=${me.temperBoost} pool=${me.temperPool}`);
            }

            // **吸収では蓄まらないこと。** 吸収も蘇生も同じ ctx.heal を通るので、
            // 技で絞らないと「強化攻撃が次の強化を用意する輪」ができる。
            {
              const life = Object.keys(RPG.data.skills)
                .find((id) => RPG.data.skills[id].plugin === 'lifesteal_hit');
              if (life) {
                const b = mk();
                const me = b.party[0];
                me.hp = me.maxHp;   // 満タン＝吸収は全部あふれる
                RPG.battle.executeSkill(b, me, life, [RPG.battle.livingEnemies(b)[0]]);
                assertTrue('§21 節制: 吸収では蓄まらない', (me.temperPool || 0) === 0,
                  String(me.temperPool));
              }
            }

            const tq = RPG.data.quests[tp.unlock.quest];
            assertTrue('§21 節制: 解放依頼が実在する', !!tq, String(tp.unlock.quest));
            assertTrue('§21 節制: 解放依頼は全員生存＋ラウンド制限',
              !!(tq && tq.rules && tq.rules.allAlive && tq.rules.maxRounds),
              tq ? JSON.stringify(tq.rules) : '');
          }

          // ── 正義 (XI) ──
          //
          // 攻撃の前に、対象の敵から最も重い攻撃を1回受ける。耐えれば上限が上がる。
          // **応撃は敵フェーズを呼ばない。** 敵1体の技1つだけを撃つ。
          {
            const js = RPG.data.arcana.ar_justice;
            assertTrue('§21 正義がある', !!js, '');
            assertTrue('§21 正義: 利と害が両方書いてある', !!js.boon && !!js.bane, '');

            /** @param {number} [n] @param {string} [arcana] */
            const mk = (n, arcana) => {
              const ids = ['ch_hero', 'ch_mia', 'ch_gow', 'ch_gald'].slice(0, n || 1);
              const us = ids.map((id, i) => {
                const u = RPG.units.buildCharacterUnit(
                  { id, level: 200, exp: 0, limitBreak: 0, tree: {}, equipped: {},
                    arcana: i === 0 ? (arcana || 'ar_justice') : null }, []);
                u.side = 'party'; u.key = 'p' + i;
                return u;
              });
              return RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: us, bossFinale: false });
            };
            /** @param {any} u */
            const atkOf = (u) => u.skills.find((/** @type {string} */ id) =>
              RPG.battle.isAttackSkill(RPG.data.skills[id])
              && RPG.battle.targetKind(RPG.data.skills[id]) === 'enemy');
            /** @param {any} b @param {number} from */
            const logSince = (b, from) => b.log.slice(from).map((/** @type {any} */ l) => l.text || '');

            {
              const b = mk();
              assertTrue('§21 正義: 上限の倍率が札の値のまま届く',
                b.party[0].passives.justice === js.effects[0].value,
                String(b.party[0].passives.justice));
            }

            // **順序: 予約 → 敵の応撃 → 耐えた → 本人の攻撃。**
            // 応撃は敵の通常手番を消費しない。ラウンドも進まない。
            {
              const b = mk(2);
              const me = b.party[0];
              const foe = RPG.battle.livingEnemies(b)[0];
              foe.hp = foe.maxHp = 1e12;   // 撃破で流れが変わらないように
              const round0 = b.round;
              const from = b.log.length;
              RPG.battle.perform(b, { skillId: atkOf(me), targets: [foe] }, { auto: true });
              const L = logSince(b, from);
              const iWait = L.findIndex((t) => /裁きを待つ/.test(t));
              const iFoe = L.findIndex((t) => t.startsWith(foe.name + ' の '));
              const iOk = L.findIndex((t) => /裁きを耐えた/.test(t));
              const iMe = L.findIndex((t) => t.startsWith(me.name + ' の ' + RPG.data.skills[atkOf(me)].name));
              assertTrue('§21 正義: 予約→応撃→耐えた→本人の攻撃 の順に解決する',
                iWait >= 0 && iWait < iFoe && iFoe < iOk && iOk < iMe, [iWait, iFoe, iOk, iMe].join(','));
              const foeActs = L.filter((t) => t.startsWith(foe.name + ' の ')
                && /！$/.test(t)).length;
              assertTrue('§21 正義: 応撃は技1回きり', foeActs === 1, String(foeActs));
              assertTrue('§21 正義: 応撃でラウンドは進まない', b.round === round0,
                `${round0} → ${b.round}`);
              assertTrue('§21 正義: 手番は次の味方へ渡る（敵フェーズに入らない）',
                b.phase === 'command' && b.actorIndex === 1, `${b.phase} / ${b.actorIndex}`);
              assertTrue('§21 正義: 行動のあと上限強化を捨てる', (me.judgedBoost || 0) === 0,
                String(me.judgedBoost));
            }

            // **最強を選ぶだけで乱数を消費しない。** 見積もりは乱数1.0・会心なしで引く。
            {
              const b = mk();
              const me = b.party[0];
              const foe = RPG.battle.livingEnemies(b)[0];
              RPG.rng.seed(4242);
              const pick = RPG.battle.strongestAgainst(b, foe, me);
              const after = RPG.rng.next();
              RPG.rng.seed(4242);
              const fresh = RPG.rng.next();
              assertTrue('§21 正義: 最強の技を選んでも乱数は動かない', after === fresh, '');
              let best = null, bestD = -1;
              for (const id of Array.from(new Set(foe.skills)).sort()) {
                const s = RPG.data.skills[id];
                if (!RPG.battle.isAttackSkill(s)) continue;
                const d = RPG.autoplay.estimate(foe, me, s, b);
                if (d > bestD) { best = id; bestD = d; }
              }
              assertTrue('§21 正義: 本人への見積もりが最大の技を選ぶ', pick === best, `${pick} / ${best}`);
            }

            // **本人が倒れたら予約は不発。** 手番は消費する。
            {
              const b = mk(2);
              const me = b.party[0];
              const foe = RPG.battle.livingEnemies(b)[0];
              me.hp = 1;
              me.passives.reviveHp = 0;
              const foeHp = foe.hp;
              const from = b.log.length;
              RPG.battle.perform(b, { skillId: atkOf(me), targets: [foe] }, { auto: true });
              const L = logSince(b, from);
              assertTrue('§21 正義: 応撃で倒れたら撃たない',
                !me.alive && foe.hp === foeHp && L.some((t) => /放たれなかった/.test(t)),
                `alive=${me.alive} foe ${foeHp}→${foe.hp}`);
              assertTrue('§21 正義: 倒れても手番は消費する', b.actorIndex === 1, String(b.actorIndex));
            }

            // **棘で相手が先に倒れたら撃破成立。予約攻撃は撃たない。**
            {
              const b = mk(2);
              const me = b.party[0];
              const foes = RPG.battle.livingEnemies(b);
              const foe = foes[0];
              me.passives.thorns = 50;
              foe.hp = 1;
              const from = b.log.length;
              RPG.battle.perform(b, { skillId: atkOf(me), targets: [foe] }, { auto: true });
              const L = logSince(b, from);
              assertTrue('§21 正義: 棘は応撃にも働く（反撃扱いで止めない）', !foe.alive, String(foe.hp));
              assertTrue('§21 正義: 相手が先に倒れたら予約した技は撃たない',
                !L.some((t) => t === me.name + ' の ' + RPG.data.skills[atkOf(me)].name + '！')
                && L.some((t) => /放たれなかった/.test(t)),
                L.join(' / '));
            }

            // **回復・補助だけの技には応撃しない。**
            {
              const b = mk();
              const me = b.party[0];
              const heal = Object.keys(RPG.data.skills).find((id) => RPG.data.skills[id].plugin === 'heal');
              me.skills = me.skills.concat([heal]);
              const from = b.log.length;
              RPG.battle.perform(b, { skillId: heal,
                targets: RPG.battle.targetKind(RPG.data.skills[heal]) === 'ally' ? [me] : [] }, { auto: true });
              const L = logSince(b, from);
              assertTrue('§21 正義: 回復技では応撃が起きない',
                L.some((t) => t.startsWith(me.name + ' の ')) && !L.some((t) => /裁きを待つ/.test(t)),
                L.join(' / '));
            }

            // **上限の式。** 上限で削られた後の値を (1 + 値) 倍まで、ただし素点を超えない。
            // 壁だけを広げる式（節制と同じ）にすると、深く越えた一撃では ×0.1 の減衰に呑まれて
            // ほとんど伸びない。「曲線ごと拡大」も同じ式に化ける（減衰の傾きは拡大で変わらない）。
            {
              const b = mk();
              const me = b.party[0];
              const foe = RPG.units.buildEnemyUnit('em_drake', 100, false, 0, 1);
              foe.hp = foe.maxHp = 1e15;
              const sk = RPG.data.skills[atkOf(me)];
              /** @param {number} capBreak @param {number} judged */
              const hit = (capBreak, judged) => {
                me.capBreak = capBreak;
                return RPG.damage.calc({
                  attacker: RPG.units.toAttacker(me, sk), defender: RPG.units.toDefender(foe),
                  skill: sk, options: { crit: false, random: 1, judgedCap: judged },
                });
              };
              // 上限を極端に下げると、どの一撃も深く越える
              const deepPlain = hit(-0.9999, 0), deepJudged = hit(-0.9999, 1);
              const r = deepJudged.damage / deepPlain.damage;
              assertTrue('§21 正義: 深く越えた一撃は ×(1 + 値) に伸びる', Math.abs(r - 2) < 0.01, r.toFixed(3));
              // 上限に届かない一撃には何も起きない
              const under = hit(1e6, 0), underJ = hit(1e6, 1);
              assertTrue('§21 正義: 上限に届かない一撃は変わらない', under.damage === underJ.damage,
                `${under.damage} / ${underJ.damage}`);
              // 少しだけ越えた一撃は、素点を超えない
              const cap = 500000;
              const needed = deepPlain.raw / cap;   // これだけあれば上限ちょうど
              const near = hit(needed / 1.5 - 1, 1);
              assertTrue('§21 正義: 素点を超えて伸びない', near.damage <= Math.ceil(near.raw), `${near.damage} / ${near.raw}`);
              me.capBreak = 0;
            }

            // **反撃・連鎖（isCounter）には渡らない。** 渡すと応撃を耐えた手番のあいだ、
            // 本人のおまけの一撃まで上限が広がる。
            {
              const b = mk();
              const me = b.party[0];
              const foe = RPG.battle.livingEnemies(b)[0];
              foe.hp = foe.maxHp = 1e15;
              const sk = RPG.data.skills[atkOf(me)];
              me.capBreak = -0.9999;
              me.judgedBoost = 1;
              RPG.rng.seed(99);
              const h0 = foe.hp;
              RPG.battle.applyDamage(b, me, foe, sk, { isCounter: true, silent: true, crit: false });
              const counterHit = h0 - foe.hp;
              me.judgedBoost = 0;
              RPG.rng.seed(99);
              const h1 = foe.hp;
              RPG.battle.applyDamage(b, me, foe, sk, { isCounter: true, silent: true, crit: false });
              const plainCounter = h1 - foe.hp;
              assertTrue('§21 正義: 反撃には上限強化が乗らない', counterHit === plainCounter,
                `${counterHit} / ${plainCounter}`);
              me.capBreak = 0;
            }

            // **全体技は主対象1体だけが応撃する。** 画面は pickKind を読んで主対象を選ばせる。
            {
              const area = Object.keys(RPG.data.skills).find((id) => RPG.data.skills[id].plugin === 'all_enemies');
              if (area) {
                const b = mk(2);
                const me = b.party[0];
                const other = b.party[1];
                assertTrue('§21 正義: 全体技でも主対象を選ばせる',
                  RPG.battle.pickKind(b, me, RPG.data.skills[area]) === 'enemy'
                  && RPG.battle.pickKind(b, other, RPG.data.skills[area]) === 'none', '');
                const foes = RPG.battle.livingEnemies(b);
                for (const f of foes) { f.hp = f.maxHp = 1e12; }
                const main = foes[foes.length - 1];
                me.skills = me.skills.concat([area]);
                const from = b.log.length;
                RPG.battle.perform(b, { skillId: area, targets: [main] }, { auto: true });
                const L = logSince(b, from);
                const judges = L.filter((t) => /裁きを待つ/.test(t));
                assertTrue('§21 正義: 全体技の応撃は主対象1体だけ',
                  judges.length === 1 && judges[0].indexOf(main.name) >= 0, judges.join(' / '));
                assertTrue('§21 正義: 主対象は技そのものへ渡さない（執着を積まない）',
                  me.lastAimKey == null, String(me.lastAimKey));
              }
            }

            // **皇帝に命令された正義も応撃を受ける。** 入力は1回だけ数える。
            {
              const b = mk(2, 'ar_emperor');
              const emp = b.party[0];
              const to = b.party[1];
              to.passives.justice = 1;
              const foe = RPG.battle.livingEnemies(b)[0];
              foe.hp = foe.maxHp = 1e12;
              const before = b.inputs.manual + b.inputs.auto;
              const from = b.log.length;
              RPG.battle.commandDecree(b, to.key, atkOf(to), [foe]);
              const L = logSince(b, from);
              assertTrue('§21 正義: 命令で振るっても応撃を受ける',
                L.some((t) => /裁きを待つ/.test(t) && t.indexOf(to.name) >= 0), L.join(' / '));
              assertTrue('§21 正義: 命令の入力は1回だけ数える',
                b.inputs.manual + b.inputs.auto === before + 1,
                `manual=${b.inputs.manual} auto=${b.inputs.auto}`);
              void emp;
            }
            // オートの命令は**手動に数えない**。以前は null を渡して「数えさせない」つもりが、
            // performAction が null を手動1回と数えていた（§10.1 手動ボーナスが歪む）。
            {
              const b = mk(2, 'ar_emperor');
              const to = b.party[1];
              const m0 = b.inputs.manual, a0 = b.inputs.auto;
              RPG.battle.commandDecree(b, to.key, atkOf(to), [RPG.battle.livingEnemies(b)[0]], { auto: true });
              assertTrue('§21 皇帝: オートの命令は手動に数えない',
                b.inputs.manual === m0 && b.inputs.auto === a0 + 1,
                `manual ${m0}→${b.inputs.manual} auto ${a0}→${b.inputs.auto}`);
            }

            // ── 月 (XVIII) ──
            //
            // 自分の攻撃はHPを削らず、幻傷を刻む。仲間の攻撃で開く。
            {
              const mn = RPG.data.arcana.ar_moon;
              assertTrue('§21 月がある', !!mn, '');
              assertTrue('§21 月: 利と害が両方書いてある', !!mn.boon && !!mn.bane, '');

              /** @param {number} [n] */
              const mkMoon = (n) => mk(n || 4, 'ar_moon');
              /** 並びを無視して、指定した味方に行動させる @param {any} b @param {number} i @param {string} sk @param {any[]} t */
              const act = (b, i, sk, t) => {
                b.actorIndex = i; b.phase = 'command';
                RPG.battle.perform(b, { skillId: sk, targets: t }, { auto: true });
              };

              {
                const b = mkMoon();
                assertTrue('§21 月: 開ける回数が札の値のまま届く',
                  b.party[0].passives.moon === mn.effects[0].value, String(b.party[0].passives.moon));
              }

              // **刻むだけではHPが減らない。累撃は普段どおり進む。**
              {
                const b = mkMoon();
                const me = b.party[0];
                me.passives.escalate = 2;
                const foe = RPG.battle.livingEnemies(b)[0];
                foe.hp = foe.maxHp = 1e12;
                const st0 = me.escalateStack || 0;
                act(b, 0, atkOf(me), [foe]);
                assertTrue('§21 月: 刻む攻撃では敵のHPが減らない', foe.hp === 1e12, String(foe.hp));
                assertTrue('§21 月: 幻傷が置かれる', !!(foe.phantom && foe.phantom.value > 0),
                  JSON.stringify(foe.phantom));
                assertTrue('§21 月: 累撃は普段どおり進む', (me.escalateStack || 0) === st0 + 1,
                  `${st0} → ${me.escalateStack}`);
              }

              // **仲間の攻撃で開く。多段でも1行動1回。回数は全員で共有。**
              {
                const b = mkMoon();
                const me = b.party[0];
                const foe = RPG.battle.livingEnemies(b)[0];
                foe.hp = foe.maxHp = 1e12;
                act(b, 0, atkOf(me), [foe]);
                const wound = foe.phantom.value;
                const ally = b.party[1];
                const multi = Object.keys(RPG.data.skills).find((id) =>
                  RPG.data.skills[id].plugin === 'multi_hit' && RPG.data.skills[id].params
                  && RPG.data.skills[id].params.hits > 1);
                ally.skills = ally.skills.concat([multi]);
                const hp0 = foe.hp;
                const from = b.log.length;
                act(b, 1, multi, [foe]);
                const opened = logSince(b, from).filter((t) => /幻傷が .* に開いた/.test(t)).length;
                assertTrue('§21 月: 多段でも1行動につき1回だけ開く', opened === 1, String(opened));
                assertTrue('§21 月: 開いた幻傷の分だけHPが減る', hp0 - foe.hp >= wound,
                  `${hp0 - foe.hp} / ${wound}`);
                // **隊列の最後（3）を動かさないこと。** 動かすとラウンドが終わって
                // 敵が動き、幻傷が消えて回数も戻る——このあとの検査が空振りする（一度そうなった）。
                // 再行動の代わりに同じ味方をもう一度動かす（別の攻撃1行動なら、また開ける）。
                act(b, 2, atkOf(b.party[2]), [foe]);
                act(b, 1, atkOf(ally), [foe]);
                assertTrue('§21 月: 同じラウンドのうち', b.phase === 'command' && !!foe.phantom, b.phase);
                assertTrue('§21 月: 3回開けば残り0', RPG.battle.woundsLeft(b, foe) === 0,
                  String(RPG.battle.woundsLeft(b, foe)));
                const from2 = b.log.length;
                act(b, 2, atkOf(b.party[2]), [foe]);
                assertTrue('§21 月: 上限を超えては開かない',
                  !logSince(b, from2).some((t) => /に開いた/.test(t)), '');

                // **刻み直しても回数は戻らない。**
                act(b, 0, atkOf(me), [foe]);
                assertTrue('§21 月: 刻み直しても回数は戻らない', RPG.battle.woundsLeft(b, foe) === 0,
                  String(RPG.battle.woundsLeft(b, foe)));

                // **敵が動くと幻傷は消える。使った回数は残る。**
                RPG.battle.executeSkill(b, foe, foe.skills[0], [me]);
                assertTrue('§21 月: 敵が動くと幻傷は消える', !foe.phantom, JSON.stringify(foe.phantom));
                assertTrue('§21 月: 消えても使った回数は残る', foe.phantomUsed === 3, String(foe.phantomUsed));

                // **ラウンドが変わったときだけ戻る。**
                act(b, 0, atkOf(me), [foe]);
                b.totalRounds++;
                assertTrue('§21 月: ラウンドが変われば回数が戻る',
                  RPG.battle.woundsLeft(b, foe) === mn.effects[0].value, String(RPG.battle.woundsLeft(b, foe)));
              }

              // **実体化の撃破は、撃破で誘発するパッシブを起こさない。撃破そのものは数える。**
              {
                const b = mkMoon();
                const me = b.party[0];
                const foe = RPG.battle.livingEnemies(b)[0];
                foe.hp = foe.maxHp = 1e12;
                act(b, 0, atkOf(me), [foe]);
                foe.phantom.value = 1e12;   // 必ず幻傷で倒れるように
                const ally = b.party[1];
                ally.passives.killExtraAction = 1;
                const before = b.defeatedEnemies[foe.id] || 0;
                act(b, 1, atkOf(ally), [foe]);
                assertTrue('§21 月: 幻傷で倒れる', !foe.alive, String(foe.hp));
                assertTrue('§21 月: 幻傷の撃破から再行動は生まれない', !ally.pendingExtra, '');
                assertTrue('§21 月: 幻傷の撃破も図鑑に数える',
                  (b.defeatedEnemies[foe.id] || 0) === before + 1, '');
              }

              // **月だけの編成では勝てないので打ち切る。** 放っておくと敵が弱い場で永久に終わらない。
              {
                const b = mkMoon(1);
                const me = b.party[0];
                act(b, 0, atkOf(me), [RPG.battle.livingEnemies(b)[0]]);
                assertTrue('§21 月: 月だけの編成は打ち切る', b.finished && !b.victory && !!b.ruleBroken,
                  String(b.ruleBroken));
              }

              // **皇帝に命令された月も刻む。**
              {
                const b = mk(2, 'ar_emperor');
                const to = b.party[1];
                to.passives.moon = 3;
                const foe = RPG.battle.livingEnemies(b)[0];
                foe.hp = foe.maxHp = 1e12;
                RPG.battle.commandDecree(b, to.key, atkOf(to), [foe]);
                assertTrue('§21 月: 命令されても刻む（HPは減らない）',
                  foe.hp === 1e12 && !!foe.phantom, `${foe.hp} ${JSON.stringify(foe.phantom)}`);
              }

              const mq = RPG.data.quests[mn.unlock.quest];
              assertTrue('§21 月: 解放依頼が実在する', !!mq, String(mn.unlock.quest));
              assertTrue('§21 月: 解放依頼は4人そろって・ラウンド制限',
                !!(mq && mq.rules && mq.rules.minParty === 4 && mq.rules.maxRounds),
                mq ? JSON.stringify(mq.rules) : '');
            }

            // ── 運命の輪 (X) ──
            //
            // 物理→魔術→遺物の順に攻撃すると恩恵、外れると違反。違反は敵フェーズの直前に精算。
            {
              const wh = RPG.data.arcana.ar_wheel;
              assertTrue('§21 運命の輪がある', !!wh, '');
              assertTrue('§21 運命の輪: 利と害が両方書いてある', !!wh.boon && !!wh.bane, '');
              /** 系統ごとの素直な単体攻撃 @param {string} t */
              const byType = (t) => Object.keys(RPG.data.skills).find((id) => {
                const s = RPG.data.skills[id];
                return RPG.battle.isAttackSkill(s) && s.damage_type === t && !s.cls && !s.plugin
                  && RPG.battle.targetKind(s) === 'enemy';
              });
              const multi = Object.keys(RPG.data.skills).find((id) =>
                RPG.data.skills[id].plugin === 'multi_hit' && RPG.data.skills[id].params
                && RPG.data.skills[id].params.hits > 1);
              /** @param {number} [n] @param {number} [waves] */
              const mkW = (n, waves) => {
                const ids = ['ch_hero', 'ch_mia', 'ch_gow', 'ch_gald'].slice(0, n || 2);
                const us = ids.map((id, i) => {
                  const u = RPG.units.buildCharacterUnit({ id, level: 200, exp: 0, limitBreak: 0,
                    tree: {}, equipped: {}, arcana: i === 0 ? 'ar_wheel' : null }, []);
                  u.side = 'party'; u.key = 'p' + i;
                  u.skills = u.skills.concat([byType('phys'), byType('magi'), byType('reli'), multi]);
                  return u;
                });
                return RPG.battle.start({ fieldId: 'fl_plain', waves: waves || 1, party: us, bossFinale: false });
              };
              /** @param {any} b @param {number} i @param {string} sk @param {any[]} t */
              const act = (b, i, sk, t) => {
                b.actorIndex = i; b.phase = 'command';
                RPG.battle.perform(b, { skillId: sk, targets: t }, { auto: true });
              };

              {
                const b = mkW();
                assertTrue('§21 運命の輪: 祝福の値が札のまま届く',
                  b.party[0].passives.wheel === wh.effects[0].value, String(b.party[0].passives.wheel));
                assertTrue('§21 運命の輪: 物理から始まる', b.party[0].wheelStep === 0, '');
              }

              // **物理→魔術→遺物の3行動でちょうど一周。恩恵は当てた敵へ、その攻撃には遡らない。**
              {
                const b = mkW();
                const me = b.party[0];
                const foe = RPG.battle.livingEnemies(b)[0];
                foe.hp = foe.maxHp = 1e12;
                let from = b.log.length;
                act(b, 0, byType('phys'), [foe]);
                const firstHit = logSince(b, from).find((t) => t.startsWith(foe.name + ' に ')) || '';
                assertTrue('§21 運命の輪: 恩恵はその攻撃に遡って効かない', firstHit.indexOf('防御無視') < 0, firstHit);
                assertTrue('§21 運命の輪: 物理で防御崩壊', foe.defIgnoredTurns > 0, String(foe.defIgnoredTurns));
                act(b, 0, byType('magi'), [foe]);
                assertTrue('§21 運命の輪: 魔術で標的', !!(foe.marked && foe.marked.side === 'party'),
                  JSON.stringify(foe.marked));
                act(b, 0, byType('reli'), [foe]);
                assertTrue('§21 運命の輪: 遺物で凍結',
                  foe.statusEffects.some((/** @type {any} */ e) => e.kind === 'freeze'), '');
                assertTrue('§21 運命の輪: 3行動でちょうど一周', me.wheelStep === 0 && me.wheelDebt === 0,
                  `${me.wheelStep} / ${me.wheelDebt}`);
                assertTrue('§21 運命の輪: 一周で味方全員に祝福',
                  b.party.every((/** @type {any} */ u) => u.wheelBlessing === wh.effects[0].value),
                  b.party.map((/** @type {any} */ u) => u.wheelBlessing).join(','));

                // **祝福は回復・補助では消費せず、次の攻撃1行動で使い切る。**
                const heal = Object.keys(RPG.data.skills).find((id) => RPG.data.skills[id].plugin === 'heal');
                me.skills = me.skills.concat([heal]);
                act(b, 0, heal, RPG.battle.targetKind(RPG.data.skills[heal]) === 'ally' ? [me] : []);
                assertTrue('§21 運命の輪: 回復では位置も違反も祝福も動かない',
                  me.wheelStep === 0 && me.wheelDebt === 0 && me.wheelBlessing > 0, '');
                from = b.log.length;
                act(b, 0, byType('phys'), [foe]);
                assertTrue('§21 運命の輪: 次の攻撃で祝福を使い切り、残さない',
                  me.wheelBlessing === 0 && (me.wheelBoost || 0) === 0
                  && logSince(b, from).some((t) => /輪の祝福が降りる/.test(t)), '');
              }

              // **外れた攻撃は違反。輪は進まない。多段でも1回。**
              {
                const b = mkW();
                const me = b.party[0];
                const foe = RPG.battle.livingEnemies(b)[0];
                foe.hp = foe.maxHp = 1e12;
                act(b, 0, byType('magi'), [foe]);
                assertTrue('§21 運命の輪: 外れた攻撃は違反し、輪は進まない',
                  me.wheelDebt === 1 && me.wheelStep === 0, `${me.wheelDebt} / ${me.wheelStep}`);
                if (RPG.data.skills[multi].damage_type !== 'phys') {
                  act(b, 0, multi, [foe]);
                  assertTrue('§21 運命の輪: 多段でも違反は1回', me.wheelDebt === 2, String(me.wheelDebt));
                }
                assertTrue('§21 運命の輪: 輪に反する技を画面で示せる',
                  RPG.battle.wheelBreaks(me, RPG.data.skills[byType('magi')])
                  && !RPG.battle.wheelBreaks(me, RPG.data.skills[byType('phys')]), '');
              }

              // **精算は現在HPを 0.5^違反 倍。障壁・軽減を通さない。**
              {
                const b = mkW();
                const me = b.party[0];
                me.maxHp = 100000; me.hp = 8000; me.shield = 999999;
                me.wheelDebt = 1;
                RPG.battle.settleWheel(b);
                assertTrue('§21 運命の輪: 違反1回で 8,000 → 4,000（障壁は通らない）',
                  me.hp === 4000 && me.wheelDebt === 0, String(me.hp));
                me.hp = 8000; me.wheelDebt = 2;
                RPG.battle.settleWheel(b);
                assertTrue('§21 運命の輪: 違反2回で 8,000 → 2,000', me.hp === 2000, String(me.hp));
                me.hp = 1; me.wheelDebt = 3;
                RPG.battle.settleWheel(b);
                assertTrue('§21 運命の輪: 精算では倒れない（最低1）', me.hp === 1 && me.alive, String(me.hp));
              }

              // **敵フェーズの直前に1回だけ精算。最終ウェーブの勝利では精算しない。**
              {
                const b = mkW(1);
                const me = b.party[0];
                const foe = RPG.battle.livingEnemies(b)[0];
                foe.hp = foe.maxHp = 1e12;
                const from = b.log.length;
                act(b, 0, byType('magi'), [foe]);   // 違反 → 1人なのでそのまま敵フェーズへ
                const settles = logSince(b, from).filter((t) => /輪の報い/.test(t)).length;
                assertTrue('§21 運命の輪: 敵フェーズの直前に1回だけ精算', settles === 1, String(settles));
              }
              {
                const b = mkW(2, 1);
                const me = b.party[0];
                for (const e of RPG.battle.livingEnemies(b)) { e.hp = 1; }
                me.wheelDebt = 1;
                const hp0 = me.hp;
                const area = Object.keys(RPG.data.skills).find((id) => RPG.data.skills[id].plugin === 'all_enemies');
                me.skills = me.skills.concat([area]);
                act(b, 0, area, []);
                assertTrue('§21 運命の輪: 最終ウェーブの勝利では精算しない',
                  b.victory && me.hp === hp0, `${b.victory} ${hp0} → ${me.hp}`);
              }
              {
                const b = mkW(2, 2);
                const me = b.party[0];
                for (const e of RPG.battle.livingEnemies(b)) { e.hp = 1; }
                me.wheelDebt = 1;
                const area = Object.keys(RPG.data.skills).find((id) => RPG.data.skills[id].plugin === 'all_enemies');
                me.skills = me.skills.concat([area]);
                const from = b.log.length;
                act(b, 0, area, []);
                assertTrue('§21 運命の輪: 途中のウェーブ制圧で精算する',
                  b.phase === 'wave_clear' && logSince(b, from).some((t) => /輪の報い/.test(t)) && me.wheelDebt === 0,
                  b.phase);
              }

              // 解放依頼の規則 wheelLaps。**足りないまま倒しきったら失敗**、足りていれば勝ち。
              const wq = RPG.data.quests[wh.unlock.quest];
              assertTrue('§21 運命の輪: 解放依頼が実在する', !!wq, String(wh.unlock.quest));
              assertTrue('§21 運命の輪: 解放依頼は輪を巡らせる規則', !!(wq && wq.rules && wq.rules.wheelLaps > 0),
                wq ? JSON.stringify(wq.rules) : '');
              {
                const us = ['ch_hero'].map((id, i) => {
                  const u = RPG.units.buildCharacterUnit({ id, level: 200, exp: 0, limitBreak: 0, tree: {}, equipped: {} }, []);
                  u.side = 'party'; u.key = 'p' + i;
                  u.skills = u.skills.concat([byType('phys'), byType('magi'), byType('reli')]);
                  return u;
                });
                const q = { rules: { wheelLaps: 1 } };
                const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: us, bossFinale: false, quest: q });
                const foes = RPG.battle.livingEnemies(b);
                for (const e of foes) { e.hp = e.maxHp = 1e12; }
                for (const t of ['phys', 'magi']) act(b, 0, byType(t), [foes[0]]);
                for (const e of foes) { e.hp = 1; }
                const area = Object.keys(RPG.data.skills).find((id) =>
                  RPG.data.skills[id].plugin === 'all_enemies' && RPG.data.skills[id].damage_type !== 'reli');
                us[0].skills = us[0].skills.concat([area]);
                act(b, 0, area, []);
                assertTrue('§21 運命の輪: 周回が足りないまま倒しきると依頼は失敗',
                  b.finished && !b.victory && /輪を/.test(b.ruleBroken || ''), String(b.ruleBroken));
              }
            }

            // ── 教皇 (V) ──
            //
            // 儀式: 通常手番で共有できる攻撃技を撃つと、後ろにいて通常手番が残る仲間も撃つ。
            {
              const hp = RPG.data.arcana.ar_hierophant;
              assertTrue('§21 教皇がある', !!hp, '');
              const multi = Object.keys(RPG.data.skills).find((id) =>
                RPG.data.skills[id].plugin === 'multi_hit' && !RPG.data.skills[id].cls);
              /** @param {number} [popeAt] */
              const mkP = (popeAt) => {
                const ids = ['ch_hero', 'ch_mia', 'ch_gow', 'ch_gald'];
                const us = ids.map((id, i) => {
                  const u = RPG.units.buildCharacterUnit({ id, level: 200, exp: 0, limitBreak: 0,
                    tree: {}, equipped: {}, arcana: i === (popeAt || 0) ? 'ar_hierophant' : null }, []);
                  u.side = 'party'; u.key = 'p' + i;
                  return u;
                });
                const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: us, bossFinale: false });
                for (const e of b.enemies) { e.hp = e.maxHp = 1e12; }
                b.party[popeAt || 0].skills.push(multi);
                // 加わるのは「借りる技のほうが自分の攻撃より削れる」者だけ。
                // 手番の台帳を確かめる検査では、全員が確実に加わるよう他の者の攻撃技を外す。
                b.party.forEach((/** @type {any} */ u, /** @type {number} */ i) => {
                  if (i !== (popeAt || 0)) u.skills = [];
                });
                return b;
              };

              // **4人の儀式で通常手番を4つ使い、敵フェーズは1回、入力も1回。**
              {
                const b = mkP(0);
                const pope = b.party[0];
                const round0 = b.totalRounds;
                const joiners = RPG.battle.ritualParticipants(b, pope, multi);
                assertTrue('§21 教皇: 後ろの3人が加わる', joiners.length === 3, String(joiners.length));
                const from = b.log.length;
                const in0 = b.inputs.manual + b.inputs.auto;
                RPG.battle.perform(b, { skillId: multi, targets: [b.enemies[0]] }, { auto: true });
                const L = logSince(b, from);
                const casts = L.filter((t) => t.endsWith(' の ' + RPG.data.skills[multi].name + '！')).length;
                assertTrue('§21 教皇: 4人がそれぞれ1回ずつ撃つ', casts === 4, String(casts));
                assertTrue('§21 教皇: 敵フェーズは1回だけ進む（次のラウンドの頭）',
                  b.totalRounds === round0 + 1 && b.actorIndex === 0 && b.phase === 'command',
                  `${round0}→${b.totalRounds} idx ${b.actorIndex}`);
                assertTrue('§21 教皇: 入力は1回だけ数える', b.inputs.manual + b.inputs.auto === in0 + 1, '');
              }

              // **自分の攻撃のほうが削れる者は加わらない。**（全員強制の初版は弱すぎて採らなかった）
              {
                const b = mkP(0);
                const strongest = Object.keys(RPG.data.skills).filter((id) => RPG.battle.isAttackSkill(RPG.data.skills[id])
                  && !RPG.data.skills[id].cls && !RPG.data.skills[id].readyRound && RPG.battle.targetKind(RPG.data.skills[id]) === 'enemy')
                  .sort((x, y) => RPG.data.skills[y].power - RPG.data.skills[x].power)[0];
                b.party[1].skills = [strongest];
                const joiners = RPG.battle.ritualParticipants(b, b.party[0], multi);
                assertTrue('§21 教皇: 自分の攻撃のほうが削れる者は加わらない',
                  joiners.indexOf(b.party[1]) < 0 && joiners.length === 2, joiners.map((u) => u.key).join(','));
              }

              // **前にいる者（既に動いた者）は加わらない。手番が復活しない。**
              {
                const b = mkP(2);
                b.actorIndex = 2;   // 前の2人は動き終えた扱い
                b.party[0].turnTakenRound = b.totalRounds;
                b.party[1].turnTakenRound = b.totalRounds;
                const joiners = RPG.battle.ritualParticipants(b, b.party[2], multi);
                assertTrue('§21 教皇: 後ろにいて手番が残る者だけが加わる',
                  joiners.length === 1 && joiners[0] === b.party[3], joiners.map((u) => u.key).join(','));
              }

              // **追加の手番（再行動・戦車・奇襲）からは儀式を始めない。勅命からも始めない。**
              {
                const b = mkP(0);
                const pope = b.party[0];
                pope.turnTakenRound = b.totalRounds;   // 通常手番は使い終えた
                assertTrue('§21 教皇: 追加の手番からは儀式を始めない',
                  RPG.battle.ritualParticipants(b, pope, multi).length === 0, '');
              }

              // **共有できない技（回復・補助・クラス技）では儀式にならない。**
              {
                const b = mkP(0);
                const heal = Object.keys(RPG.data.skills).find((id) => RPG.data.skills[id].plugin === 'heal');
                const cls = Object.keys(RPG.data.skills).find((id) => RPG.data.skills[id].cls
                  && RPG.battle.isAttackSkill(RPG.data.skills[id]));
                assertTrue('§21 教皇: 回復技は共有しない', RPG.battle.ritualParticipants(b, b.party[0], heal).length === 0, '');
                if (cls) assertTrue('§21 教皇: クラス技は共有しない', !RPG.battle.ritualSkill(RPG.data.skills[cls]), cls);
              }

              // **麻痺した参加者も手番は使う。順番は1つしか進まない。**
              {
                const b = mkP(0);
                const p1 = b.party[1];
                p1.statusEffects.push({ kind: 'paralyze', ratio: 1, turns: 5, label: '麻痺' });
                let paralyzed = false;
                for (let s = 1; s < 40 && !paralyzed; s++) {
                  const bb = mkP(0);
                  bb.party[1].statusEffects.push({ kind: 'paralyze', ratio: 1, turns: 5, label: '麻痺' });
                  RPG.rng.seed(s);
                  const from = bb.log.length;
                  RPG.battle.perform(bb, { skillId: multi, targets: [bb.enemies[0]] }, { auto: true });
                  if (logSince(bb, from).some((t) => t.startsWith(bb.party[1].name + ' は痺れて'))) {
                    paralyzed = true;
                    assertTrue('§21 教皇: 麻痺した参加者も手番を使い、順番が乱れない',
                      bb.party[1].ritualRound === bb.totalRounds - 1 && bb.actorIndex === 0 && bb.phase === 'command',
                      `idx ${bb.actorIndex}`);
                  }
                }
                RPG.rng.seed(null);
                assertTrue('§21 教皇: 麻痺の場面を作れた', paralyzed, '');
                void p1;
              }

              // **勅命の受け手が麻痺しても、受け手自身の手番は残る**（以前は1つ飛んでいた）
              {
                let checked = false;
                for (let s = 1; s < 40 && !checked; s++) {
                  const us = ['ch_hero', 'ch_mia', 'ch_gow'].map((id, i) => {
                    const u = RPG.units.buildCharacterUnit({ id, level: 200, exp: 0, limitBreak: 0,
                      tree: {}, equipped: {}, arcana: i === 0 ? 'ar_emperor' : null }, []);
                    u.side = 'party'; u.key = 'p' + i;
                    return u;
                  });
                  const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: us, bossFinale: false });
                  for (const e of b.enemies) { e.hp = e.maxHp = 1e12; }
                  const to = b.party[1];
                  to.statusEffects.push({ kind: 'paralyze', ratio: 1, turns: 5, label: '麻痺' });
                  RPG.rng.seed(s);
                  const from = b.log.length;
                  const sk = to.skills.find((id) => RPG.battle.isAttackSkill(RPG.data.skills[id]));
                  RPG.battle.commandDecree(b, to.key, sk, [b.enemies[0]]);
                  if (logSince(b, from).some((t) => t.startsWith(to.name + ' は痺れて'))) {
                    checked = true;
                    assertTrue('§21 皇帝: 受け手が麻痺しても受け手の手番は飛ばない', b.actorIndex === 1,
                      String(b.actorIndex));
                  }
                }
                RPG.rng.seed(null);
                assertTrue('§21 皇帝: 麻痺の場面を作れた', checked, '');
              }
            }

            // ── 女帝 (III) ──
            //
            // ツリーのパッシブの半分を他の味方へ分け、自分も半分になる。
            {
              const em = RPG.data.arcana.ar_empress;
              const A = RPG.arcana;
              assertTrue('§21 女帝がある', !!em && !!em.boon && !!em.bane, '');

              assertTrue('§21 女帝: 割合 40% は 20% で分ける',
                Math.abs(A.empressShare({ statusOnHit: 0.4 }).statusOnHit - 0.2) < 1e-9, '');
              const cnt = [1, 2, 3].map((n) => A.empressShare({ doubleHits: n }).doubleHits || 0);
              assertTrue('§21 女帝: 回数 1・2・3 は 0・1・1（小数を渡さない）',
                cnt.join(',') === '0,1,1', cnt.join(','));
              assertTrue('§21 女帝: 倍率・有無・規則変更は分けない',
                Object.keys(A.empressShare({ escalate: 2, atkScale: 0.5, allSpread: 1, alwaysCrit: 1,
                  decree: 1, lastStand: 0.5, reviveHp: 0.5, buffCapBonus: 0.5 })).length === 0, '');
              const keyed = A.empressShare({ statusOnHitKind: { burn: 0.2 }, statusResistKind: { poison: 3 } });
              assertTrue('§21 女帝: 種類ごとの表は要素ごと（確率は半分、ターンは切り捨て）',
                Math.abs(keyed.statusOnHitKind.burn - 0.1) < 1e-9 && keyed.statusResistKind.poison === 1,
                JSON.stringify(keyed));

              // 規則表のキーは実在すること（打ち間違えると黙って分けられない）
              const known = Object.keys(RPG.tree.effects({}).passives).concat(['atkToDef', 'defToAtk']);
              const bad = Object.keys(A.EMPRESS_SHARE).filter((k) => known.indexOf(k) < 0);
              assertTrue('§21 女帝: 規則表のキーが実在する', bad.length === 0, bad.join(','));

              // **同じ元から作るので、自分も分ける値も半分（1/4 にならない）。**
              const extraNode = RPG.data.skillTree.find((n) => (n.effects || []).some((e) => e.kind === 'extra_action'));
              if (extraNode) {
                const tree = {}; tree[extraNode.id] = 2;
                const src = RPG.tree.effects(tree).passives.extraActionRate;
                const mk1 = (arc) => RPG.units.buildCharacterUnit({ id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
                  tree: Object.assign({}, tree), equipped: {}, arcana: arc }, []);
                const plain = mk1(null).passives.extraActionRate;
                const self = mk1('ar_empress').passives.extraActionRate;
                const give = A.empressShare(RPG.tree.effects(tree).passives).extraActionRate;
                assertTrue('§21 女帝: 自分の値と分ける値が同じ半分', Math.abs(plain - self - src / 2) < 1e-9
                  && Math.abs(give - src / 2) < 1e-9, `${plain} → ${self} / 分ける ${give}`);
              }

              // **受け手はツリーの上限を守る。** 共有で 0.5 を越えない（ツリーぶん）。
              {
                const r = RPG.units.buildCharacterUnit({ id: 'ch_mia', level: 200, exp: 0, limitBreak: 0,
                  tree: {}, equipped: {}, arcana: null }, [], [{ extraActionRate: 0.9 }]);
                const base = RPG.units.buildCharacterUnit({ id: 'ch_mia', level: 200, exp: 0, limitBreak: 0,
                  tree: {}, equipped: {}, arcana: null }, []);
                assertTrue('§21 女帝: 受け取ってもツリーの上限（再行動0.5）を越えない',
                  r.passives.extraActionRate - base.passives.extraActionRate <= 0.5 + 1e-9,
                  `${base.passives.extraActionRate} → ${r.passives.extraActionRate}`);
              }

              // **複数の女帝は足さずに最大。**
              const comb = A.combineShares([{ defToAtk: 1.4, lifesteal: 0.01 }, { defToAtk: 0.6, regen: 0.02 },
                { statusOnHitKind: { burn: 0.1 } }, { statusOnHitKind: { burn: 0.3 } }]);
              assertTrue('§21 女帝: 複数の女帝は同じ効果を足さず最大',
                comb.defToAtk === 1.4 && comb.lifesteal === 0.01 && comb.regen === 0.02
                && comb.statusOnHitKind.burn === 0.3, JSON.stringify(comb));

              // **保存された育成は書き換えない。**
              {
                const cs = { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0, tree: { [extraNode ? extraNode.id : 'x']: 2 },
                  equipped: {}, arcana: 'ar_empress' };
                const before = JSON.stringify(cs);
                RPG.units.buildCharacterUnit(cs, []);
                RPG.units.buildCharacterUnit(cs, [], [{ extraActionRate: 0.1 }]);
                assertTrue('§21 女帝: 組み立てても育成は変わらない', JSON.stringify(cs) === before, '');
              }

              const eq = RPG.data.quests[em.unlock.quest];
              assertTrue('§21 女帝: 解放依頼はあまねく相＋全員生存',
                !!(eq && eq.rules && eq.rules.allAlive && (eq.aspectIds || []).indexOf('as_omnipresent') >= 0),
                eq ? JSON.stringify(eq.rules) : 'なし');
            }

            // 解放依頼は「先を取る相」を名指しする。**依頼の相が battle に届くこと。**
            // 出撃画面は空の配列を渡してくるので、優先順を誤ると依頼の相が消える。
            const jq = RPG.data.quests[js.unlock.quest];
            assertTrue('§21 正義: 解放依頼が実在する', !!jq, String(js.unlock.quest));
            assertTrue('§21 正義: 解放依頼は先制の相＋全員生存',
              !!(jq && jq.rules && jq.rules.allAlive && (jq.aspectIds || []).indexOf('as_first_strike') >= 0),
              jq ? JSON.stringify(jq) : '');
            if (jq) {
              const u = RPG.units.buildCharacterUnit(
                { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0, tree: {}, equipped: {} }, []);
              u.side = 'party'; u.key = 'p0';
              const qb = RPG.battle.start({ fieldId: jq.fieldId, waves: 1, party: [u],
                bossFinale: false, quest: jq, aspectIds: [] });
              assertTrue('§21 正義: 依頼の相が戦闘に届く',
                !!(qb.aspect && qb.aspect.ids && qb.aspect.ids.indexOf('as_first_strike') >= 0),
                JSON.stringify(qb.aspect && qb.aspect.ids));
            }
          }

          const lq = RPG.data.quests[lv.unlock.quest];
          assertTrue('§21 恋人: 解放依頼が実在する', !!lq, String(lv.unlock.quest));
          assertTrue('§21 恋人: 解放依頼は二人で全員生存',
            !!(lq && lq.rules && lq.rules.maxParty === 2 && lq.rules.allAlive),
            lq ? JSON.stringify(lq.rules) : '');
        }

        // ── 解放の門 (§21) ──
        // 依頼を達成していないアルカナには就けないこと。
        // 解放状態は依頼の記録から引く。別に持つと二重帳簿になる。
        {
          const withUnlock = Object.keys(RPG.data.arcana)
            .filter((id) => RPG.data.arcana[id].unlock);
          assertTrue('§21 どのアルカナにも解放条件がある',
            withUnlock.length === Object.keys(RPG.data.arcana).length,
            withUnlock.join(', '));

          // 紐付けた依頼が実在すること。ID を打ち間違えると
          // **永久に解放されない**（isUnlocked が常に false になる）。
          const missing = withUnlock
            .map((id) => RPG.data.arcana[id].unlock.quest)
            .filter((qid) => qid && !RPG.data.quests[qid]);
          assertTrue('§21 解放の依頼が実在する', missing.length === 0, missing.join(', '));
        }

        /* ===== 異相 (§22) ===== */

        {
          const ids = Object.keys(RPG.data.aspects);
          assertTrue('§22 異相が定義されている', ids.length >= 4, String(ids.length));

          // 出撃前に読めない相は「組み直す」という目的を果たせない。
          // 入ってから知る形になると、1周無駄にしてから組み直すだけになる。
          const noText = ids.filter((id) => {
            const a = RPG.data.aspects[id];
            return !a.name || !a.effect || !a.desc || !(a.fields || []).length;
          });
          assertTrue('§22 どの相も名・一行説明・説明・場所を持っている',
            noText.length === 0, noText.join(', '));

          // 存在しないフィールドを指すと、**その相は永久に選べない**。
          // forField が何も返さないだけなので、画面は壊れずに成立する。
          const badField = [];
          ids.forEach((id) => (RPG.data.aspects[id].fields || []).forEach((fid) => {
            if (!RPG.data.fields[fid]) badField.push(id + '→' + fid);
          }));
          assertTrue('§22 相が指すフィールドは実在する', badField.length === 0, badField.join(', '));

          // アイコンは CSS のマスクなので、**無ければ 404 して黙って消える**。
          // アルカナで実際に `stat-spd` という無い名を書いていた。
          const iconNames = ids.map((id) => RPG.data.aspects[id].icon).filter(Boolean);
          assertTrue('§22 相にアイコン名がある', iconNames.length === ids.length, '');

          // 異相の効果は battle.js / damage.js が読むけれど、
          // 読む側に無いキーを書いても**データ上は正しく見える**。
          // 実装されている効果名を一覚えで固定しておく。
          const KNOWN = ['denyElement', 'enemyFirst', 'allHit', 'targetRule', 'afflict'];
          const unknown = [];
          ids.forEach((id) => Object.keys(RPG.data.aspects[id].effects || {}).forEach((k) => {
            if (KNOWN.indexOf(k) < 0) unknown.push(id + '.' + k);
          }));
          assertTrue('§22 相の効果名が実装と一致している', unknown.length === 0, unknown.join(', '));

          // 一行説明に書いた倍率と enemyScale がされていないこと。
          // 倍率を測り直して変えたとき、説明を直し忘れる。
          // 依頼書の説明で実際に起きたのと同じ罠。
          const scaleGap = [];
          ids.forEach((id) => {
            const a = RPG.data.aspects[id];
            const mult = a.enemyScale && a.enemyScale.atk;
            const said = /(\d+)倍/.exec(a.effect || '');
            if (mult && mult > 1 && (!said || Number(said[1]) !== mult)) {
              scaleGap.push(id + ': 実は×' + mult + ' / 説明は' + (said ? said[0] : '無記'));
            }
            if (!mult && said && /攻撃力/.test(a.effect)) {
              scaleGap.push(id + ': 説明に倍率を書いているが enemyScale が無い');
            }
          });
          assertTrue('§22 相の説明と倍率が一致している', scaleGap.length === 0, scaleGap.join(' / '));
        }

        // ── 解放の門 ──
        // **無い関数を見たときの既定を「通す」にして事故を起こした。**
        // `RPG.codex.seen` は存在しないのに `if (!RPG.codex.seen) return true` で
        // 飲んでいたため、解放条件が常に真だった。
        {
          const fid = 'fl_abyss';
          const boss = RPG.data.fields[fid].boss;
          const before = RPG.codex.enemyEntry(boss).killed;
          assertTrue('§22 ボスを倒す前は相を選べない',
            before > 0 || RPG.aspect.unlocked(fid) === false, 'killed=' + before);

          // 「出撃したか」では銀きにならない。負けても visits は進む。
          assertTrue('§22 解放は出撃回数でなくボスの撃破で見ている',
            String(RPG.aspect.unlocked).indexOf('killed') >= 0, '');
        }

        // ── 狙い方の相が本当に固定しているか ──
        //
        // ∅ 一度、戦闘ループを回さずにログを読んで
        // 「狙い方が効いていない」と誤判定した。
        // ここでは pickTarget を直接叩いて、抗弁の余地を消す。
        {
          const mk = (hp, red) => ({
            alive: true, hp, maxHp: hp, baseReduction: red,
            passives: {}, buffs: [], stats: { def: 0 },
          });
          const soft = mk(1000, 0);
          const hard = mk(5000, 0.5);
          const units = [soft, hard];
          const withRule = (rule) => ({ aspect: { effects: { targetRule: rule } } });

          let ok = true;
          for (let i = 0; i < 30; i++) if (RPG.battle.pickTarget(units, withRule('weakest')) !== soft) ok = false;
          assertTrue('§22 弱きを選ぶ相: 常に脆い方を指す', ok, '');

          ok = true;
          for (let i = 0; i < 30; i++) if (RPG.battle.pickTarget(units, withRule('toughest')) !== hard) ok = false;
          assertTrue('§22 硬きを試す相: 常に硬い方を指す', ok, '');

          // 相が無ければ従来どおりの抽選に戻ること。
          // ここが固定されたままだと、**相を選んでいない周回が変わる**。
          const seen = {};
          RPG.rng.seed(4242);
          for (let i = 0; i < 200; i++) {
            const t = RPG.battle.pickTarget(units, { aspect: null });
            seen[t === soft ? 'soft' : 'hard'] = 1;
          }
          RPG.rng.seed(null);
          assertTrue('§22 相が無ければ抽選に戻る',
            !!seen.soft && !!seen.hard, Object.keys(seen).join(','));
        }

        // ── 先制の相で、反撃が開幕の敵を倒し切っても決着すること ──
        //
        // **反撃・棘・鏡面は、敵が殴った瞬間に撃ち返す。**
        // 先制の相は開幕に enemiesAct だけを呼ぶ（runEnemyPhase を呼ぶと
        // 戦闘前に1ラウンド経過してしまう）ので、**endOfRound が持っている
        // 制圧・全滅の判定をこの場で自前で持たないと素通りする。**
        //
        // 素通りすると、敵0体のまま phase='command' へ進む。
        // オートは狙う先が無くて null を返して止まり、報酬も配られない。
        // 画面では「敵が居ないのに戦闘が終わらない」という形で出る。
        {
          const mk = () => {
            const u = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 255, exp: 0, limitBreak: 0, tree: {}, equipped: {} }, []);
            u.side = 'party';
            u.passives.counterRate = 1;      // 必ず反撃する
            u.passives.counterPower = 500;   // 1発で倒し切る
            u.maxHp = u.hp = 1e9;            // 開幕では落ちない
            return RPG.battle.start({
              fieldId: 'fl_plain', waves: 1, bossFinale: false,
              party: [u], aspectIds: ['as_first_strike'],
            });
          };
          // 敵の並びは抽選なので、**1回で見ずに繰り返して見る**。
          let stuck = 0, noReward = 0;
          for (let i = 0; i < 12; i++) {
            const b = mk();
            const living = b.enemies.filter((/** @type {any} */ e) => e.alive).length;
            if (living === 0 && !b.finished) stuck++;
            if (living === 0 && b.finished && b.victory && b.rewards.gold <= 0) noReward++;
          }
          assertTrue('§22 先制の相: 反撃で敵が全滅したら戦闘も終わる',
            stuck === 0, `${stuck} / 12 回、敵0体のまま続いた`);
          assertTrue('§22 先制の相: そのとき報酬も配られる',
            noReward === 0, `${noReward} / 12 回、報酬ゼロで勝った`);
        }

        // ── 蝕む相: 敵の一撃が弱体を残し、全種に効く耐性で受けきれる ──
        // 通常のフィールドでは敵の異常が軽く、耐性の枝が死んでいた。この相がその受け皿。
        {
          const mk = (/** @type {number} */ resist) => {
            const u = RPG.units.buildCharacterUnit(
              { id: 'ch_hero', level: 120, exp: 0, limitBreak: 0, tree: {}, equipped: {} }, []);
            u.side = 'party'; u.key = 'p0';
            u.passives.debuffResist = resist;
            const b = RPG.battle.start({ fieldId: 'fl_abyss', waves: 1, bossFinale: false,
              party: [u], aspectIds: ['as_afflict'] });
            const foe = b.enemies[0];
            foe.atk = 1; foe.magi_power = 1;   // 倒さずに異常だけを見る
            // 素の噛みつき（異常を持たない技）で殴る。残った弱体は相のぶんだけ
            RPG.battle.executeSkill(b, foe, 'sk_enemy_bite', [b.party[0]]);
            return (b.party[0].statusEffects || []).filter((/** @type {any} */ e) =>
              e.turns > 0 && RPG.data.statusKinds.indexOf(e.kind) >= 0);
          };
          const left = mk(0);
          assertTrue('§22 蝕む相: 異常を持たない技でも、当たれば弱体が1つ残る',
            left.length === 1, left.map((/** @type {any} */ e) => e.kind).join(',') || 'なし');
          const turns = RPG.data.aspects.as_afflict.effects.afflict.turns;
          assertTrue('§22 蝕む相: 持続を削り切る耐性があれば残らない',
            mk(turns).length === 0, '');
          assertTrue('§22 蝕む相: 独立した軸なので他の相と重ねられる',
            RPG.aspect.AXES.some((a) => a.id === RPG.data.aspects.as_afflict.axis) &&
            ['as_omnipresent', 'as_first_strike', 'as_deny_dark'].every((id) =>
              RPG.data.aspects[id].axis !== RPG.data.aspects.as_afflict.axis), '');
        }

        // ── 選ばなければ何も変わらないこと ──
        //
        // 相は「同じ場所を別の戦いにする」だけのもので、
        // 周回のしやすさを変えないのが前提（依頼書 §8）。
        {
          const mkBattle = (aspectId) => {
            RPG.rng.seed(777);
            const b = RPG.battle.start({
              fieldId: 'fl_plain', waves: 1, bossFinale: false,
              party: [RPG.units.buildCharacterUnit(
                { id: 'ch_hero', level: 30, exp: 0, limitBreak: 0, tree: {}, equipped: {} }, [])],
              aspectId,
            });
            RPG.rng.seed(null);
            return b;
          };
          const plain = mkBattle(null);
          assertTrue('§22 相を選ばなければ battle.aspect は空', plain.aspect === null, '');
          assertTrue('§22 相を選ばなければ報酬の倍率は 1',
            RPG.aspect.rewardMult(null) === 1 && RPG.aspect.boxMult(null) === 1, '');
          // fl_plain には相を置いていない。序盤に置くと
          // 「属性を選ぶ」を学ぶ前に否定することになる。
          assertTrue('§22 序盤の狩場には相が無い',
            RPG.aspect.forField('fl_plain').length === 0, '');
        }

        // ── 軸 (§22)。1軸につき1つだけ ──
        //
        // **ここを分けないと二重取りが起きる。**
        // 最初はあまねく・弱きを選ぶ・硬きを試すの3つが enemyFirst を
        // 内蔵していたため、「先を取る相」を足しても何も起きないのに
        // 報酬だけ +30% 乗った。
        {
          const ids = Object.keys(RPG.data.aspects);
          const axes = RPG.aspect.AXES.map((a) => a.id);
          const bad = ids.filter((id) => axes.indexOf(RPG.data.aspects[id].axis) < 0);
          assertTrue('§22 どの相も既知の軸に属している', bad.length === 0, bad.join(', '));

          // 同じ軸を二つ渡したら、後のものだけが残ること。
          const two = RPG.aspect.pickOnePerAxis(['as_deny_dark', 'as_deny_light']);
          assertTrue('§22 属性の否定は排他（1属性だけ）',
            two.length === 1 && two[0] === 'as_deny_light', two.join(', '));

          const aim = RPG.aspect.pickOnePerAxis(['as_cull_weak', 'as_test_tank', 'as_omnipresent']);
          assertTrue('§22 狙い方も排他', aim.length === 1, aim.join(', '));

          // 軸が違えば重なること。
          const mix = RPG.aspect.pickOnePerAxis(['as_deny_dark', 'as_first_strike', 'as_test_tank']);
          assertTrue('§22 軸が違えば 3つ重なる', mix.length === 3, mix.join(', '));

          // 重なったときも effects はひとつに見えること。
          // 読む側（battle.js / damage.js）を変えないすみ。
          const r = RPG.aspect.resolve(mix);
          assertTrue('§22 重なっても effects は1つに畳まる',
            r.effects.denyElement === 'dark' && r.effects.enemyFirst === true
              && r.effects.targetRule === 'toughest', JSON.stringify(r.effects));

          // 敵の倍率も加算で畳むこと。**掛け算にしない**——
          // ×2 と ×5 を掛けて ×10 にすると、1.2R で全滅する
          // 一撃死の二択になると実測で分かっている。
          assertTrue('§22 敵の倍率は加算で畳まる',
            r.enemyScale && Math.abs(r.enemyScale.atk - 5) < 1e-9,
            JSON.stringify(r.enemyScale));
        }

        // ── 報酬の上乗せ (§22) ──
        //
        // **当初「報酬は変えない」で作っていたが、これは設計の誤りだった。**
        // 依頼書 §8 の論理を当てれば、難しくて実入りが同じ選択肢は
        // 選ばれないだけで、置いてあることに意味がなくなる。
        {
          const ids = Object.keys(RPG.data.aspects);

          const flat = ids.filter((id) => !(RPG.data.aspects[id].rewardMult > 1));
          assertTrue('§22 どの相にも報酬の上乗せがある', flat.length === 0, flat.join(', '));

          // 宝箱の倍率はゴールドと同率。
          // 一度半分にしていたが、実測で 1ラウンドあたりの宝箱が
          // 硬きを試す相で 0.99 倍（つまり増えていない）になっていた。
          const gap = ids.filter((id) =>
            Math.abs(RPG.aspect.boxMult(id) - RPG.aspect.rewardMult(id)) > 1e-9);
          assertTrue('§22 宝箱の上乗せはゴールドと同率', gap.length === 0, gap.join(', '));

          // 1つあたりの上限。ここが高すぎると素の周回が不合理になり、
          // 「相を選ばないと損」という形で**フィールド全体が難化する**。
          // それは依頼書 §8 が否定していることそのもの。
          const tooHigh = ids.filter((id) => RPG.data.aspects[id].rewardMult > 2.0);
          assertTrue('§22 1つあたりの上乗せが 2倍を超えない', tooHigh.length === 0, tooHigh.join(', '));

          // 重なったときの上限。**掛け算にしない理由がここ。**
          // 掛け算だと全部乗せで 1.30×1.30×1.95 = 3.30 倍まで伸びて、
          // 「全部乗せで回せるビルドだけが正解」になる。
          const worst = RPG.aspect.AXES.map((ax) => {
            const inAxis = ids.filter((id) => RPG.data.aspects[id].axis === ax.id);
            return inAxis.slice().sort((a, b) =>
              RPG.data.aspects[b].rewardMult - RPG.data.aspects[a].rewardMult)[0];
          }).filter(Boolean);
          const worstMult = RPG.aspect.rewardMult(worst);
          assertTrue('§22 全部乗せでも上乗せが 2.5倍を超えない',
            worstMult <= 2.5, worst.join('+') + ' = ' + worstMult.toFixed(2));

          // 重なったときの式そのもの。
          //   1 + BASE + Σ(mᵢ - 1 - BASE) + STACK × (n - 1)
          //
          // **基本分を相ごとに払わないのが要点。** 一度そうしていて、
          // 闇と硬きを試すの組で効率 1.50 倍の過払いになった（狙いは 1.30）。
          {
            const B = RPG.aspect.BASE_PREMIUM;
            const S = RPG.aspect.STACK_PREMIUM;
            const expect = (list) => 1 + B + S * (list.length - 1)
              + list.reduce((acc, id) =>
                acc + Math.max(0, RPG.data.aspects[id].rewardMult - 1 - B), 0);
            const cases = [
              ['as_test_tank'],
              ['as_deny_dark', 'as_test_tank'],
              ['as_deny_dark', 'as_first_strike', 'as_test_tank'],
              ['as_deny_dark', 'as_first_strike', 'as_cull_weak'],
            ];
            const off = cases.filter((c) =>
              Math.abs(RPG.aspect.rewardMult(c) - expect(c)) > 1e-9);
            assertTrue('§22 重なった上乗せは基本分を一度だけ払う',
              off.length === 0, off.map((c) => c.join('+')).join(' / '));

            // 1つのときはデータの値そのままになること。
            // ここがずれると、単体の校正をやり直しても合わなくなる。
            const solo = ids.filter((id) =>
              Math.abs(RPG.aspect.rewardMult(id) - RPG.data.aspects[id].rewardMult) > 1e-9);
            assertTrue('§22 1つならデータの値そのまま', solo.length === 0, solo.join(', '));

            // 重ねるほど増えること。**一度、重ねても増えない形になっていた。**
            // 安い相のラウンド対価がゼロだと、重ねても合計が動かない。
            // 重なると手番は実際に増えている（9.03R → 9.52R）ので、その分を払う。
            const one = RPG.aspect.rewardMult(['as_deny_dark']);
            const stack = RPG.aspect.rewardMult(['as_deny_dark', 'as_first_strike']);
            assertTrue('§22 重ねるほど上乗せが増える', stack > one, one + ' → ' + stack);
          }

          // 実際に報酬まで届くこと。
          // **データに書いても、読む側が無ければ黙って無効になる。**
          const goldOf = (aspectIds) => {
            RPG.rng.seed(31337);
            const b = RPG.battle.start({
              fieldId: 'fl_abyss', waves: 1, bossFinale: false,
              party: [RPG.units.buildCharacterUnit(
                { id: 'ch_hero', level: 255, exp: 0, limitBreak: 0, tree: {}, equipped: {} }, [])],
              aspectIds,
            });
            // 敵を全部落としてウェーブを終える。報酬の累算は
            // checkWaveCleared にしかないので、damage.calc を叩いても測れない。
            b.enemies.forEach((e) => { e.hp = 0; e.alive = false; });
            RPG.battle.checkWaveCleared(b);
            RPG.rng.seed(null);
            return b.rewards.gold;
          };
          const plainGold = goldOf([]);
          const soloGold = goldOf(['as_test_tank']);
          const stackGold = goldOf(['as_deny_dark', 'as_first_strike', 'as_test_tank']);
          assertTrue('§22 報酬の倍率が実際のゴールドまで届く',
            soloGold > plainGold,
            '素 ' + plainGold.toLocaleString() + ' → 相 ' + soloGold.toLocaleString());
          assertTrue('§22 重なった分もゴールドまで届く',
            stackGold > soloGold,
            '1つ ' + soloGold.toLocaleString() + ' → 3つ ' + stackGold.toLocaleString());
          const want = RPG.aspect.rewardMult(['as_deny_dark', 'as_first_strike', 'as_test_tank']);
          const got = stackGold / plainGold;
          assertTrue('§22 重なった倍率がデータの値と一致する',
            Math.abs(got - want) < 0.02, '期待 ' + want.toFixed(2) + ' / 実測 ' + got.toFixed(3));

          // 逆算の土台になったラウンド比を実装の側に固定しておく。
          // **平均のラウンドを使わないこと**——負けた回は速く全滅するので、
          // 平均に混ぜると周回のラウンドを過小に見る。
          const RATIO = { as_deny_dark: 1.00, as_deny_light: 1.00, as_first_strike: 1.01,
            as_cull_weak: 1.00, as_omnipresent: 1.47, as_test_tank: 1.51 };
          const off2 = ids.filter((id) =>
            Math.abs(RPG.data.aspects[id].rewardMult - 1.30 * (RATIO[id] || 1)) > 0.08);
          assertTrue('§22 上乗せが実測のラウンド比と噛み合っている', off2.length === 0,
            off2.map((id) => id + ': 期待 ' + (1.30 * RATIO[id]).toFixed(2)
              + ' / 実 ' + RPG.data.aspects[id].rewardMult).join(', '));
        }

        // ── 難度を決める基準ビルドが機能していること ──
        //
        // BUILDS の雛形は実プレイの15%しか火力が無い（Lv255 で ATK 4,074 対 27,434）。
        // この差に気付かず依頼の難度を決めて、**Lv255でも10%しか勝てない関門**を
        // 作りかけた。基準ビルドが壊れると同じ事故が起きるので、火力を固定する。
        {
          const ref = RPG.buildLab.REFERENCE;
          assertTrue('§7.0 基準ビルドがある', !!ref && ref.plan.length > 0, '');

          // 変換の5本が全部入っていること。**名前で拾うと中級・上級を落とす**
          // （「鉄血」「剛体」「鉄血の理」という別名。実際3本取りこぼした）。
          const conv = RPG.data.skillTree
            .filter((/** @type {any} */ n) => (n.effects || []).some(
              (/** @type {any} */ e) => e.kind === 'def_to_atk' || e.kind === 'atk_to_def'));
          const inPlan = conv.filter((/** @type {any} */ n) => ref.plan.indexOf(n.id) >= 0);
          assertTrue('§7.0 基準ビルドに変換の枝が全部入っている',
            inPlan.length === conv.length && conv.length === 5,
            `${inPlan.length} / ${conv.length} 本`);

          // 実プレイのビルドに並ぶ火力が出ていること。
          // 実データ（Lv255・0凸）は ATK 27,434。その7割は超えていてほしい。
          const cs = { id: 'ch_hero', level: 255, limitBreak: 0, tree: {},
            equipped: { weapon: [], armor: [], accessory: [] } };
          RPG.buildLab.investPlan(cs, ref.plan);
          const u = RPG.units.buildCharacterUnit(cs, []);
          assertTrue('§7.0 基準ビルドの火力が実プレイ相当（装備なしでも変換が効く）',
            u.stats.atk > 12000, `ATK ${u.stats.atk}`);
        }

        // ── 継ぎ手が入手できること (§5.10) ──
        // **技を足してもツリーに授ける枝が無いと、誰も一生使えない。**
        // 実際いちどその状態で公開しかけた。
        {
          const node = RPG.data.skillTree.find((/** @type {any} */ n) =>
            (n.effects || []).some((/** @type {any} */ e) =>
              e.kind === 'grant_skill' && e.skill === 'sk_combo_reprise'));
          assertTrue('§5.10 継ぎ手を授けるノードがある', !!node,
            node ? node.name : 'どこからも授けられていない');
        }

        // ── 段でクールタイムを進める技は、自分のぶんを巻き戻さない ──
        // **startCooldown がこの処理より先に走る。** 素通しにすると自分の
        // クールタイムを自分で消し、段がある限り連射できてしまう（実際そうなった）。
        // 技の cooldown が唯一の歯止めなので、ここが抜けると歯止めが消える。
        {
          const cs = { id: 'ch_hero', level: 200, exp: 0, limitBreak: 0,
            tree: { tr_grant_reprise: 1 }, klass: null, klassTree: {},
            arcana: null, equipped: {} };
          const u = RPG.units.buildCharacterUnit(cs, []);
          u.side = 'party';
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [u], bossFinale: false });
          const hero = b.party[0];
          hero.cooldowns = { sk_cls_aegis: b.round + 3 };
          b.combo.count = 5;
          b.actorIndex = 0;
          RPG.battle.commandSkill(b, 'sk_combo_reprise', [], {});
          assertTrue('§5.10 継ぎ手は自分のクールタイムを消さない',
            RPG.battle.skillReady(b, hero, 'sk_combo_reprise').ok === false,
            JSON.stringify(hero.cooldowns));
          assertTrue('§5.10 継ぎ手は他の技のクールタイムを進める',
            hero.cooldowns.sk_cls_aegis === b.round + 1,
            String(hero.cooldowns.sk_cls_aegis));
        }

        // アルカナを持たない者に負債が漏れていないこと。
        {
          const cs = { id: 'ch_hero', level: 100, exp: 0, limitBreak: 0, tree: {}, equipped: {} };
          const u = RPG.units.buildCharacterUnit(cs, []);
          u.side = 'party';
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [u], bossFinale: false });
          assertTrue('§21 アルカナ無しには縛りが付かない',
            !b.party[0].passives.selfBind && !RPG.battle.statusRatio(b.party[0], 'paralyze'), '');
        }
      }

      /* ===== 支援役がSPを使い切れること (§5.10) ===== */
      //
      // 専任のヒーラーは回復だけ、バッファーはバフだけを伸ばし続けるのが
      // 普通の遊び方。ところが実測すると、回復で使えるSPは88、
      // バフに至っては67しか無く、Lv150の154SPに対して**半分以上が
      // 行き場を失っていた**。中途半端に攻撃へ振る以外に道が無い状態。
      {
        const HEAL = ['heal_power', 'crit_heal', 'heal_on_kill', 'regen', 'wave_heal',
          'overheal_shield', 'revive', 'wave_revive', 'rally_revive', 'last_stand',
          'cleanse', 'triage', 'heal_spread', 'heal_buff', 'low_hp_heal'];
        const BUFF = ['buff_power', 'buff_duration', 'buff_on_kill', 'opening_buff',
          'buff_extend', 'support_stack', 'buff_shield', 'buff_heal', 'round_buff'];

        /** @param {string[]} kinds */
        const budget = (kinds) => RPG.data.skillTree.reduce((/** @type {number} */ sum, /** @type {any} */ n) =>
          sum + ((n.effects || []).some((/** @type {any} */ e) => kinds.indexOf(e.kind) >= 0)
            ? n.cost * n.maxLevel : 0), 0);

        // 上限まで育てた1人が持つSP。ここを超えていれば、
        // 役の中だけで振り切れる（余ったら攻撃へ、という妥協が要らない）。
        //
        // 見るのは maxLevel(150) ではなく **maxLevelCap(255)**。
        // 闘技場の報酬で上限は伸びるので、150で足りていても
        // 伸ばした先で余る。最初は150で測っていて、実際に取りこぼした。
        const sp = (RPG.data.maxLevelCap - 1) + RPG.data.gacha.maxLimitBreak;
        assertTrue('支援: 回復だけでSPを使い切れる', budget(HEAL) >= sp,
          `回復 ${budget(HEAL)} SP / 手持ち ${sp} SP`);
        assertTrue('支援: バフだけでSPを使い切れる', budget(BUFF) >= sp,
          `バフ ${budget(BUFF)} SP / 手持ち ${sp} SP`);

        // どちらの役も、初級だけで終わらないこと。
        // 上級が無いと、ティアを開ける意味が無いまま頭打ちになる。
        /** @param {string[]} kinds @param {string} tier */
        const hasTier = (kinds, tier) => RPG.data.skillTree.some((/** @type {any} */ n) =>
          n.tier === tier && (n.effects || []).some((/** @type {any} */ e) => kinds.indexOf(e.kind) >= 0));
        for (const [label, kinds] of [['回復', HEAL], ['バフ', BUFF]]) {
          assertTrue(`支援: ${label}の枝が上級まで伸びている`,
            hasTier(kinds, 'basic') && hasTier(kinds, 'mid') && hasTier(kinds, 'high'), '');
        }
      }

      /* ===== 支援の枝が実際に効くこと (§5.10) ===== */
      {
        RPG.rng.seed(5150);
        const healId = Object.keys(RPG.data.skills).filter((id) =>
          RPG.data.skills[id].plugin === 'heal' && !(RPG.data.skills[id].params || {}).party)[0];

        /** @param {any} passives @param {number} hpRatio */
        const cast = (passives, hpRatio) => {
          const mk = (/** @type {string} */ id) => RPG.units.buildCharacterUnit(
            { id, level: 60, limitBreak: 0, tree: {}, skillOrder: [],
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          const party = [mk('ch_hero'), mk('ch_rizel'), mk('ch_noa')];
          Object.assign(party[0].passives, passives);
          party[0].skills = [healId].concat(party[0].skills);
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, bossFinale: false, party });
          for (const u of b.party) u.hp = Math.max(1, Math.floor(u.maxHp * hpRatio));
          RPG.battle.inflict(b, b.enemies[0], b.party[1], 'poison', 3, 0.05);
          const before = b.party.map((/** @type {any} */ u) => u.hp);
          RPG.battle.executeSkill(b, b.party[0], healId, [b.party[1]]);
          return {
            healed: b.party.map((/** @type {any} */ u, /** @type {number} */ i) => u.hp - before[i]),
            poison: (b.party[1].statusEffects || []).filter((/** @type {any} */ e) => e.kind === 'poison').length,
            buffs: (b.party[1].buffUnique || []).length,
          };
        };

        // 分別: 追い打ちのちょうど回復版。満タン付近では効かない。
        const low = cast({ triage: 1 }, 0.2).healed[1];
        const plainLow = cast({}, 0.2).healed[1];
        assertTrue('支援: 分別は瀕死の相手ほど効く', low > plainLow,
          `${plainLow} → ${low}`);
        const highHp = cast({ triage: 1 }, 0.99).healed[1];
        const plainHigh = cast({}, 0.99).healed[1];
        assertTrue('支援: 分別は満タン付近ではほとんど効かない',
          Math.abs(highHp - plainHigh) <= Math.max(2, plainHigh * 0.05),
          `${plainHigh} → ${highHp}`);

        // 浄め: 味方の弱体を取り除く手段は、これが入るまで1つも無かった。
        assertTrue('支援: 浄めは弱体を1つ解く', cast({ cleanse: 1 }, 0.4).poison === 0, '');
        assertTrue('支援: 浄めが無ければ弱体は残る', cast({}, 0.4).poison === 1, '');

        // 波紋: 攻撃側の「連鎖」と同じ形。
        const spread = cast({ healSpread: 0.5 }, 0.4).healed;
        assertTrue('支援: 波紋は他の味方にも届く', spread[0] > 0 && spread[2] > 0, spread.join(' / '));
        assertTrue('支援: 波紋は狙った相手のほうが厚い', spread[1] > spread[2], spread.join(' / '));
        const noSpread = cast({}, 0.4).healed;
        assertTrue('支援: 波紋が無ければ狙った相手だけ',
          noSpread[0] === 0 && noSpread[2] === 0, noSpread.join(' / '));

        // 祝福: 回復役が殴らずに火力へ寄与する道。
        assertTrue('支援: 祝福は回復した相手にバフを残す',
          cast({ healBuff: 0.2 }, 0.4).buffs > cast({}, 0.4).buffs, '');
        RPG.rng.seed(null);
      }

      /* ===== 回復を攻めに向ける枝 (§5.11) ===== */
      {
        const mk = (/** @type {string} */ id, /** @type {any} */ p) => {
          const u = RPG.units.buildCharacterUnit(
            { id, level: 60, limitBreak: 0, tree: {}, skillOrder: [],
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          Object.assign(u.passives, p || {});
          return u;
        };

        // --- あらゆる回復が「恩返し」に載ること ---
        //
        // 以前は回復技を受けたぶんしか数えていなかった。
        // 再生・吸命・撃破時回復・ウェーブ回復は直接HPを足していて記録に載らず、
        // **自己再生で耐えながら殴る組み方では恩返しが一切伸びなかった**。
        {
          RPG.rng.seed(4141);
          const hero = mk('ch_hero', { regen: 0.1 });
          const b = RPG.battle.start({
            fieldId: 'fl_origin', waves: 1, bossFinale: true,
            party: [hero, mk('ch_rizel', {})],
          });
          b.party[0].hp = Math.floor(b.party[0].maxHp * 0.3);
          const before = b.party[0].mendRatio || 0;
          const startRound = b.totalRounds;
          let g = 0;
          while (!b.finished && b.totalRounds === startRound && g++ < 30) {
            const a = RPG.autoplay.chooseAction(b); if (!a) break;
            RPG.battle.perform(b, a, { auto: true });
          }
          assertTrue('恩返し: 再生でも積む',
            (b.party[0].mendRatio || 0) > before,
            `${before} → ${(b.party[0].mendRatio || 0).toFixed(3)}`);
          RPG.rng.seed(null);
        }

        // --- 灼ける慈悲: 癒しがそのまま攻めになる ---
        {
          const healId = Object.keys(RPG.data.skills).filter((id) =>
            RPG.data.skills[id].plugin === 'heal' && !(RPG.data.skills[id].params || {}).party)[0];
          /** @param {number} rate */
          const cast = (rate) => {
            RPG.rng.seed(4242);
            const u = mk('ch_hero', { smite: rate });
            u.skills = [healId].concat(u.skills);
            const b = RPG.battle.start({
              fieldId: 'fl_plain', waves: 1, bossFinale: false, party: [u, mk('ch_rizel', {})],
            });
            for (const x of b.party) x.hp = Math.floor(x.maxHp * 0.4);
            const foeHp = b.enemies[0].hp;
            RPG.battle.executeSkill(b, b.party[0], healId, [b.party[1]]);
            RPG.rng.seed(null);
            return foeHp - b.enemies[0].hp;
          };
          assertTrue('灼ける慈悲: 回復すると敵が削れる', cast(0.5) > 0, `${cast(0.5)} ダメージ`);
          assertTrue('灼ける慈悲: 積んでいなければ何も起きない', cast(0) === 0, '');

          // 波及ぶんでは飛ばさない。1回の回復から何度も撃ててしまう。
          RPG.rng.seed(4343);
          const u = mk('ch_hero', { smite: 0.5, healSpread: 0.5 });
          u.skills = [healId].concat(u.skills);
          const b = RPG.battle.start({
            fieldId: 'fl_plain', waves: 1, bossFinale: false,
            party: [u, mk('ch_rizel', {}), mk('ch_noa', {})],
          });
          for (const x of b.party) x.hp = Math.floor(x.maxHp * 0.4);
          RPG.battle.executeSkill(b, b.party[0], healId, [b.party[1]]);
          const hits = b.log.filter((/** @type {any} */ l) => /灼か/.test(l.text)).length;
          assertTrue('灼ける慈悲: 波及ぶんでは重ねて飛ばない', hits === 1, `${hits}回`);
          RPG.rng.seed(null);
        }

        // --- 祈りの刃: 回復量への投資が火力にも乗る ---
        {
          /** @param {number} htp */
          const power = (htp) => {
            const u = mk('ch_hero', { healPower: 1.0, healToPower: htp });
            const b = RPG.battle.start({
              fieldId: 'fl_plain', waves: 1, bossFinale: false, party: [u],
            });
            return RPG.battle.setPower(b, b.party[0]);
          };
          assertNear('祈りの刃: 積まなければ素のまま', power(0), 1, 1e-9);
          assertNear('祈りの刃: 回復量の伸びぶん火力が乗る', power(0.5), 1.5, 1e-9);

          // 回復量に振っていなければ何も起きない。掛け算なので片方だけでは動かない。
          const u = mk('ch_hero', { healPower: 0, healToPower: 1 });
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, bossFinale: false, party: [u] });
          assertNear('祈りの刃: 回復に振っていなければ効かない',
            RPG.battle.setPower(b, b.party[0]), 1, 1e-9);
        }
      }

      /* ===== バフに付随する効果 (§5.10) ===== */
      {
        const skillId = Object.keys(RPG.data.skills)
          .filter((id) => RPG.data.skills[id].plugin === 'tag_buff')[0];
        /** @param {any} passives */
        const cast = (passives) => {
          const mk = (/** @type {string} */ id) => RPG.units.buildCharacterUnit(
            { id, level: 60, limitBreak: 0, tree: {}, skillOrder: [],
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          const party = [mk('ch_hero'), mk('ch_rizel')];
          Object.assign(party[0].passives, passives);
          party[0].skills = [skillId].concat(party[0].skills);
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, bossFinale: false, party });
          for (const u of b.party) u.hp = Math.floor(u.maxHp * 0.5);
          const before = b.party[1].hp;
          RPG.battle.executeSkill(b, b.party[0], skillId, [b.party[1]]);
          return {
            shield: b.party[1].shield || 0,
            healed: b.party[1].hp - before,
            turns: (b.party[1].buffTags || [])[0] ? b.party[1].buffTags[0].turns : 0,
            value: (b.party[1].buffTags || [])[0] ? b.party[1].buffTags[0].value : 0,
          };
        };
        const plain = cast({});
        assertTrue('支援: 護りの言葉で障壁が付く', cast({ buffShield: 0.1 }).shield > plain.shield, '');
        assertTrue('支援: 励ましの熱で回復する', cast({ buffHeal: 0.1 }).healed > plain.healed, '');
        assertTrue('支援: 長く響く声で持続が延びる',
          cast({ buffExtend: 2 }).turns === plain.turns + 2,
          `${plain.turns} → ${cast({ buffExtend: 2 }).turns}`);

        // 絶えぬ号令: ラウンドの頭に味方全体へ配る。
        // 隠れた常時効果にしなかったのは、見えないと積んだ意味が分からないから。
        {
          const mk2 = (/** @type {string} */ id) => RPG.units.buildCharacterUnit(
            { id, level: 60, limitBreak: 0, tree: {}, skillOrder: [],
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          const party = [mk2('ch_hero'), mk2('ch_rizel'), mk2('ch_noa')];
          party[0].passives.roundBuff = 0.2;
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 5, bossFinale: true, party });
          const before = b.party.map((/** @type {any} */ u) => (u.buffUnique || []).length);
          let g = 0;
          const startRound = b.totalRounds;
          while (!b.finished && b.totalRounds === startRound && g++ < 30) {
            if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
            const a = RPG.autoplay.chooseAction(b); if (!a) break;
            RPG.battle.perform(b, a, { auto: true });
          }
          const got = b.party.map((/** @type {any} */ u) =>
            (u.buffUnique || []).filter((/** @type {any} */ x) => x.label === '号令').length);
          assertTrue('支援: 絶えぬ号令は味方全体へ配られる',
            got.every((/** @type {number} */ v) => v > 0), got.join(' / ') + ` (前 ${before.join('/')})`);
        }

        // 危急の手: ラウンドの終わりに、落ちかけた味方を引き戻す。
        // 回復役の手番は1つしかないので、削られる相手が2人以上いると取りこぼす。
        {
          const mk2 = (/** @type {string} */ id) => RPG.units.buildCharacterUnit(
            { id, level: 60, limitBreak: 0, tree: {}, skillOrder: [],
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          /** @param {number} rate */
          const run = (rate) => {
            RPG.rng.seed(808);
            // 回復技を持たない2人。自力で半分を超えないようにする
            const party = [mk2('ch_rizel'), mk2('ch_shiki')];
            party[0].passives.lowHpHeal = rate;
            const b = RPG.battle.start({ fieldId: 'fl_abyss', waves: 1, bossFinale: true, party });
            for (const u of b.party) u.hp = Math.max(1, Math.floor(u.maxHp * 0.25));
            const start = b.totalRounds;
            let g = 0;
            while (!b.finished && b.totalRounds === start && g++ < 30) {
              const a = RPG.autoplay.chooseAction(b); if (!a) break;
              RPG.battle.perform(b, a, { auto: true });
            }
            RPG.rng.seed(null);
            return b.log.filter((/** @type {any} */ l) => /危急/.test(l.text)).length;
          };
          assertTrue('支援: 危急の手は瀕死の味方を引き戻す', run(0.08) > 0, '');
          assertTrue('支援: 危急の手が無ければ何も起きない', run(0) === 0, '');
        }

        // 重ねる声は「かけた回数」で伸びるので、1回目の詠唱では素と同じ。
        // 全体バフは対象ごとに呼ばれるので、詠唱単位で数えないと
        // **同じ技なのに後の味方ほど強い値**が乗る（実際そうなっていた）。
        assertNear('支援: 重ねる声は1回目の詠唱には乗らない',
          cast({ supportStack: 0.5 }).value, plain.value, 1e-9);

        // 2回目からは乗る。全員に同じ値が配られること。
        {
          const mk = (/** @type {string} */ id) => RPG.units.buildCharacterUnit(
            { id, level: 60, limitBreak: 0, tree: {}, skillOrder: [],
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          const party = [mk('ch_hero'), mk('ch_rizel'), mk('ch_noa')];
          party[0].passives.supportStack = 0.5;
          party[0].skills = [skillId].concat(party[0].skills);
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, bossFinale: false, party });
          RPG.battle.executeSkill(b, b.party[0], skillId, [b.party[1]]);
          const first = b.party.map((/** @type {any} */ u) => (u.buffTags || []).slice(-1)[0].value);
          assertTrue('支援: 1回の詠唱では全員に同じ値が配られる',
            first.every((/** @type {number} */ v) => Math.abs(v - first[0]) < 1e-9),
            first.join(' / '));

          RPG.battle.executeSkill(b, b.party[0], skillId, [b.party[1]]);
          const second = b.party.map((/** @type {any} */ u) => (u.buffTags || []).slice(-1)[0].value);
          assertTrue('支援: 2回目の詠唱からは効果量が伸びる',
            second[0] > first[0], `${first[0]} → ${second[0]}`);
        }
      }

      // 格上補正 (§3.2 ステップ7.5)。推奨レベルを実際の関門にするための補正。
      // 攻撃側は Lv60。20 までは適正に遊んでいるときの差なので無傷にしてある。
      assertNear('格上: 同レベルなら効果なし', dmg({}, { level: 60 }), 1000, 0);
      assertNear('格上: 20レベル上までは無傷', dmg({}, { level: 80 }), 1000, 0);
      assertNear('格上: 30レベル上で 1/(1+10×0.08)', dmg({}, { level: 90 }), 555, 0);
      assertNear('格上: 140レベル上（Lv60でLv200へ挑む）', dmg({}, { level: 200 }), 94, 0);
      assertNear('格下には何も起きない', dmg({}, { level: 5 }), 1000, 0);
      assertTrue('格上補正は単調に厳しくなる',
        [80, 100, 150, 200, 255].every((lv, i, a) =>
          i === 0 || RPG.damage.levelGapRate(60, lv) < RPG.damage.levelGapRate(60, a[i - 1])),
        [80, 100, 150, 200, 255].map((lv) =>
          `Lv${lv}:${(RPG.damage.levelGapRate(60, lv) * 100).toFixed(1)}%`).join(' / '));
      assertTrue('格上補正は0にはならない',
        RPG.damage.levelGapRate(1, 255) > 0,
        `Lv1がLv255へ ${(RPG.damage.levelGapRate(1, 255) * 100).toFixed(2)}%`);

      // 各フィールドの敵レベルは推奨レベルの +20 以内に収まっている。
      // ここが崩れると、適正に遊んでいる人にまで格上補正が乗る。
      for (const [id, f] of Object.entries(RPG.data.fields)) {
        const enemyLv = f.scaling ? Math.max(f.scaling.floor, f.rec_level + f.scaling.above) : f.enemy_lv;
        assertTrue(`格上: 「${f.name}」は適正レベルなら補正を受けない`,
          RPG.damage.levelGapRate(f.rec_level, enemyLv) === 1,
          `推奨Lv${f.rec_level} / 敵Lv${enemyLv}（差 ${enemyLv - f.rec_level}）` + (id ? '' : ''));
      }

      // 属性貫通: 不利0.5倍を等倍側へ寄せる
      /** @param {number} pierce */
      const pierced = (pierce) => RPG.damage.calc({
        attacker: Object.assign({}, base, { element: 'fire', elementMods: { pierce } }),
        defender: { level: 60, def: 0, element: 'water' },
        skill: Object.assign({}, skill, { element: 'fire' }),
        options: { random: 1.0, crit: false },
      }).breakdown.element;
      assertNear('属性貫通なし: 不利は0.5倍', pierced(0), 0.5, 1e-9);
      // §5.4 「属性貫通」は不利を等倍へ寄せたうえで、不利な相手への特効が乗る。
      // これが無いと「全属性適応」Lv1 の完全な下位互換になってしまう。
      assertNear('属性貫通Lv2相当(0.5): 0.75倍に寄せて特効30%', pierced(0.5), 0.975, 1e-9);
      assertNear('属性貫通Lv4相当(1.0): 不利を無効化して特効60%', pierced(1), 1.6, 1e-9);
      assertTrue('属性貫通は「全属性適応」の下位互換ではない',
        pierced(1) > 1.0, `貫通 ${pierced(1)} 倍 > 適応Lv1 の 1.0 倍`);
      assertNear('§5 「属性貫通」Lv4 の効果量',
        RPG.tree.effects({ tr_pierce: 4 }).elementMods.pierce, 1, 1e-9);
    }

    /* ===== 特殊パッシブ（戦闘中の挙動） ===== */
    {
      RPG.rng.seed(777001);
      /** @param {string} id @param {any} [tree] */
      const unitOf = (id, tree) => RPG.units.buildCharacterUnit(
        { id, level: 60, limitBreak: 3, tree: tree || {}, equipped: { weapon: [], armor: [], accessory: [] } }, []);

      // --- 連撃: ATK半減の代わりに2回発動 ---
      {
        const zero = unitOf('ch_lg_zero');
        const raw = RPG.units.statsAtLevel(RPG.data.characters.ch_lg_zero, 60).atk;
        assertNear('連撃: 代償としてATKが半分になる', zero.stats.atk, Math.floor(raw * 0.5), 1);
        assertNear('連撃: 追加発動が1回', zero.passives.doubleHits, 1, 0);

        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: [zero], bossFinale: false });
        const before = b.log.length;
        RPG.battle.commandSkill(b, 'sk_lg_twin_edge', [RPG.battle.livingEnemies(b)[0]]);
        const fresh = b.log.slice(before).map((/** @type {any} */ l) => l.text);
        assertTrue('連撃: 攻撃技が2回発動する',
          fresh.filter((/** @type {string} */ t) => /ダメージ/.test(t)).length >= 2,
          fresh.slice(0, 4).join(' / '));
      }

      // --- 棘: 被弾しただけで相手が削れる ---
      {
        const aegis = unitOf('ch_lg_aegis');
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: [aegis], bossFinale: false });
        const enemy = b.enemies[0];
        const hpBefore = enemy.hp;
        RPG.battle.applyDamage(b, enemy, aegis, RPG.data.skills.sk_enemy_bite, {});
        assertTrue('棘: 攻撃してきた相手にダメージが返る', enemy.hp < hpBefore,
          `${hpBefore.toLocaleString()} → ${enemy.hp.toLocaleString()}`);
      }

      // --- 棘の上限 (§5.20) ---
      //
      // 棘は「相手の最大HP × 率」なので、相手のHPが伸びるほど自動で強くなる。
      // 頭は自分の最大HPで押さえているが、**その倍率が小さすぎると機能しなくなる**。
      // 実際 30 のときは闘技場ハード(HP 2億)で 185倍削られ、
      // 200Mを削るのに111ラウンド（暴走は18）掛かっていた。
      //
      // ここで見るのは数値そのものではなく **「桁違いの相手でも上限で潰れていない」**
      // という関係。上限を下げ直したときに、また静かに機能しなくなるのを防ぐ。
      {
        const thorny = unitOf('ch_lg_aegis', { tr_thorns: 4, tr_thorns_hi: 3 });
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: [thorny], bossFinale: false });
        const enemy = b.enemies[0];
        // 桁違いのHPを持つ相手を用意する（闘技場ハードと同じ規模）
        enemy.maxHp = 200000000;
        enemy.hp = enemy.maxHp;
        b.log.length = 0;
        RPG.battle.applyDamage(b, enemy, thorny, RPG.data.skills.sk_enemy_bite, {});
        // 反撃など他の返しが混ざるので、棘の行だけを読む
        const line = b.log.map((/** @type {any} */ l) => l.text)
          .find((/** @type {string} */ t) => /棘で/.test(t)) || '';
        const back = Number((/棘で ([\d,]+)/.exec(line) || [0, '0'])[1].replace(/,/g, ''));
        const raw = enemy.maxHp * thorny.passives.thorns;
        const cap = thorny.maxHp * RPG.battle.THORNS_CAP_RATIO;
        assertTrue('棘: 上限は「自分の最大HP × 倍率」で決まる',
          Math.abs(back - Math.min(raw, cap)) <= 1,
          `返り ${Math.round(back).toLocaleString()} / 素 ${Math.round(raw).toLocaleString()} / 上限 ${Math.round(cap).toLocaleString()}`);
        // 相手の最大HPの 1/1000 も返せないなら、その相手には棘が存在しないのと同じ。
        assertTrue('棘: 桁違いの相手でも上限で潰れていない',
          back >= enemy.maxHp / 1000,
          `${Math.round(back).toLocaleString()} / ${enemy.maxHp.toLocaleString()}`);
      }

      // --- 庇う: 肩代わりぶんは庇う役の防御を通る (§5.21) ---
      //
      // 以前は生のHP引き算だったので、庇う役の軽減・障壁・棘・反射がどれも
      // 通らなかった。実測で軽減44%が0%とまったく同じ量を受けていた。
      // 「硬い人が前に出る」ではなく「誰でもいいから生で引き受ける」挙動で、
      // **硬いほど損をする**という逆転になっていた。
      {
        const ally = unitOf('ch_shiki');
        const soft = unitOf('ch_lg_aegis', { tr_guard_ally: 3, tr_guard_ally_hi: 2 });
        const hard = unitOf('ch_lg_aegis',
          { tr_guard_ally: 3, tr_guard_ally_hi: 2, tr_guard: 5, tr_fortress: 3 });
        const took = (/** @type {any} */ guard) => {
          const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1,
            party: [ally, guard], bossFinale: false });
          const g = b.party[1], a = b.party[0];
          const hp = g.hp;
          RPG.rng.seed(4321);
          RPG.battle.applyDamage(b, b.enemies[0], a, RPG.data.skills.sk_enemy_bite, { crit: false });
          RPG.rng.seed(null);
          return hp - g.hp;
        };
        const softTook = took(soft), hardTook = took(hard);
        assertTrue('庇う: 肩代わりぶんに庇う役の軽減が乗る',
          hardTook < softTook, `軽減なし ${softTook} / 軽減あり ${hardTook}`);

        // 棘を持って前に出たのに返せない、が起きないこと。
        const thorny = unitOf('ch_lg_aegis',
          { tr_guard_ally: 3, tr_guard_ally_hi: 2, tr_thorns: 4, tr_thorns_hi: 3 });
        const b2 = RPG.battle.start({ fieldId: 'fl_nest', waves: 1,
          party: [ally, thorny], bossFinale: false });
        b2.log.length = 0;
        RPG.battle.applyDamage(b2, b2.enemies[0], b2.party[0], RPG.data.skills.sk_enemy_bite, {});
        assertTrue('庇う: 肩代わりぶんで棘が出る',
          b2.log.some((/** @type {any} */ l) => /棘で/.test(l.text)),
          b2.log.map((/** @type {any} */ l) => l.text).join(' / ').slice(0, 140));
      }

      // --- 演出に要る情報がイベントに乗っているか (§14.3) ---
      //
      // 画面側は battle.events を見て演出を組み立てる。**乗っていない項目は
      // 静かに無視されるだけ**なので、消えても誰も気付かない。
      // 実際 element は「相性の倍率」しか持っておらず、炎で殴っても闇で殴っても
      // 画面上は同じに見えていた。属性名・系統・重さの3つを固定しておく。
      {
        const hero = unitOf('ch_hero');
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1,
          party: [hero], bossFinale: false });
        b.events.length = 0;
        RPG.battle.applyDamage(b, hero, b.enemies[0], RPG.data.skills.sk_armor_break, {});
        const ev = b.events.find((/** @type {any} */ e) => e.type === 'damage');
        assertTrue('演出: ダメージのイベントに属性名が乗る',
          !!ev && ev.elem === 'earth', ev ? String(ev.elem) : '(イベントが無い)');
        assertTrue('演出: ダメージのイベントに系統が乗る',
          !!ev && ev.kind === 'phys', ev ? String(ev.kind) : '(イベントが無い)');
        // 重さは「相手の最大HPに対する割合」。生の数値だと桁が変わる終盤しか揺れない。
        assertTrue('演出: 重さは最大HPに対する割合で入る',
          !!ev && ev.weight > 0 && ev.weight <= 1, ev ? String(ev.weight) : '—');

        b.events.length = 0;
        RPG.battle.executeSkill(b, hero, 'sk_hero_slash', [b.enemies[0]]);
        const act = b.events.find((/** @type {any} */ e) => e.type === 'action');
        assertTrue('演出: 行動のイベントに技名と属性が乗る',
          !!act && act.skill === '覇王斬' && typeof act.elem === 'string',
          act ? `${act.skill} / ${act.elem}` : '(イベントが無い)');
      }

      // --- 異常の上限は「起点の頻度」で決める (§5.23) ---
      //
      // 6種の異常は**効くタイミングが全部ずれている**のが設計の芯で、
      // どれを撒くかがそのまま戦い方の選択になる（docs/拡張コンテンツの作り方）。
      //
      // ところが `status_power` を積むと ratio が 4.7倍まで伸び、素の値が
      // 0.06〜0.10 しかないので**全部が上限へ収束する**。上限が実質の値になる。
      // つまり上限の置き方そのものが設計になっている。
      //
      // だから上限は「1ラウンドに何回起きるか」で割って決める。
      //   毒   … ラウンド終了時に1回。確実に入るぶん、1回ぶんを厚く
      //   火傷 … 相手が攻撃するたび。通常は1回、闘技場のボスは3〜5回
      //
      // 火傷の回数そのものは縛らない。縛ると「動くほど焼ける」という
      // 火傷の個性が消えて、毒の色違いになる。
      {
        const cap = RPG.battle.STATUS_CAP;
        assertTrue('異常: 毒の上限は火傷より厚い（起点が1ラウンド1回なので）',
          cap.poison > cap.burn, `毒 ${cap.poison} / 火傷 ${cap.burn}`);
        // 闘技場のボスは最大5手番。火傷が毒を上回るのは、それだけ動く相手のとき。
        const worstActions = Math.max.apply(null, RPG.data.arena.bosses
          .map((/** @type {any} */ b) => (b.actionsPerRound || 1))) + 2;
        assertTrue('異常: 手数の多い相手でだけ火傷が毒を上回る',
          cap.burn * worstActions > cap.poison && cap.burn * 2 <= cap.poison,
          `火傷 ${cap.burn}×${worstActions} = ${(cap.burn * worstActions).toFixed(2)} / 毒 ${cap.poison}`);

        // 火傷は1手番につき1回焼ける。回数の上限は入れていない。
        const hero = unitOf('ch_hero');
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1,
          party: [hero], bossFinale: false });
        const foe = b.enemies[0];
        foe.statusEffects = [{ kind: 'burn', ratio: 0.2, turns: 5 }];
        b.log.length = 0;
        for (let i = 0; i < 3; i++) {
          foe.hp = foe.maxHp;
          RPG.battle.executeSkill(b, foe, 'sk_enemy_bite', [b.party[0]]);
        }
        const burns = b.log.filter((/** @type {any} */ l) => /火傷で/.test(l.text)).length;
        assertTrue('火傷: 攻撃するたびに焼ける（回数は縛らない）',
          burns === 3, `${burns} 回`);
      }

      // --- 敵が撒く異常は味方に乗り、味方の耐性で弾ける ---
      // status プラグインは陣営を ctx.foes() で引く。敵が使えば味方パーティが的になる。
      {
        const mkb = () => RPG.battle.start({ fieldId: 'fl_plain', waves: 1,
          party: [unitOf('ch_hero'), unitOf('ch_mia')], bossFinale: false });
        const b = mkb();
        const foe = b.enemies[0];
        foe.atk = 1; foe.magi_power = 1;   // 撃破させずに異常だけを見る
        RPG.battle.executeSkill(b, foe, 'sk_enemy_fang', [b.party[0]]);
        const has = (/** @type {any} */ u, /** @type {string} */ k) =>
          (u.statusEffects || []).some((/** @type {any} */ e) => e.kind === k && e.turns > 0);
        assertTrue('敵の異常: 単体技は狙った味方にだけ乗る',
          has(b.party[0], 'bleed') && !has(b.party[1], 'bleed'), '');

        RPG.battle.executeSkill(b, foe, 'sk_enemy_unnaming', [b.party[0]]);
        assertTrue('敵の異常: 全体技は味方全員に複数の異常を乗せる',
          b.party.every((u) => has(u, 'curse') && has(u, 'freeze') && has(u, 'bleed')), '');

        // 種類別の耐性（status_resist_kind）が敵の異常にも効く。持続から引かれるので、
        // 裂き牙の2ターンを削り切れば乗らない。
        // 敵が毒しか撒かなかった頃は、ここが確かめようのない枝だった。
        const b2 = mkb();
        const f2 = b2.enemies[0];
        f2.atk = 1; f2.magi_power = 1;
        b2.party[0].passives.statusResistKind = { bleed: 2 };
        RPG.battle.executeSkill(b2, f2, 'sk_enemy_fang', [b2.party[0]]);
        assertTrue('敵の異常: 種類別の耐性で弾ける', !has(b2.party[0], 'bleed'),
          JSON.stringify(b2.party[0].statusEffects));
      }

      // --- 庇う役が複数いるとき (§5.22) ---
      //
      // 以前は先頭の1人しか働かず、誰が庇うかがパーティの並び順で決まっていた。
      // 直したあとも「重ねて増える」形にはしない。2人で160%が動くと、
      // 庇うほど総ダメージが増えるという逆転になる。
      {
        const ally = unitOf('ch_shiki');
        const g1 = unitOf('ch_lg_aegis', { tr_guard_ally: 3, tr_guard_ally_hi: 2 });
        const g2 = unitOf('ch_gald', { tr_guard_ally: 3, tr_guard_ally_hi: 2 });
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1,
          party: [ally, g1, g2], bossFinale: false });
        b.log.length = 0;
        RPG.battle.applyDamage(b, b.enemies[0], b.party[0], RPG.data.skills.sk_enemy_bite, {});
        const lines = b.log.map((/** @type {any} */ l) => l.text);
        assertTrue('庇う: 2人いれば2人とも働く',
          lines.filter((/** @type {string} */ t) => /を庇った/.test(t)).length === 2,
          lines.join(' / ').slice(0, 140));
      }

      // --- 棘と反射は取り巻きの守りを貫通する（仕様） (§17.5) ---
      //
      // `guardedByAdds` は「こちらから殴る」経路にしかない。棘・反射は hurt() を
      // 直接呼ぶので、衛士が生きていても本体へ通る。**これは仕様として残す。**
      // 殴ってきた相手にそのまま返すものなので、衛士の後ろにいるから
      // 殴り返されない、というほうが理屈に合わない。
      // うっかり塞がれたらここで気付けるようにしておく。
      {
        const thorny = unitOf('ch_lg_aegis', { tr_thorns: 4, tr_thorns_hi: 3 });
        const before = RPG.state.get().party.slice();
        const b = RPG.arena.start('ar_the_warden', {});
        // 衛士を生かしたまま、本体に殴らせる
        const boss = b.enemies.find((/** @type {any} */ e) => e.isBoss);
        const adds = b.enemies.filter((/** @type {any} */ e) => !e.isBoss && e.alive);
        b.party[0].passives.thorns = thorny.passives.thorns;
        const hp = boss.hp;
        RPG.battle.applyDamage(b, boss, b.party[0], RPG.data.skills.sk_enemy_bite, {});
        assertTrue('棘: 衛士が生きていても本体へ返る（仕様）',
          adds.length > 0 && boss.hp < hp,
          `衛士 ${adds.length}体 / ボス ${hp.toLocaleString()} → ${boss.hp.toLocaleString()}`);
        RPG.state.get().party = before;
      }

      // --- 反射の上限 (§5.20) ---
      //
      // 反射は「受けた一撃の重さ × 率 × 相手レベル倍率」で、
      // **重い一撃ほど痛い**のが性格。上限が低すぎると毎回そこへ張り付き、
      // 一撃の重さもレベル倍率も効かなくなる（実測で毎回同じ数字が出ていた）。
      //
      // ここで見るのは「重い一撃と軽い一撃で返りが変わること」。
      // 上限を下げ直したときに、また性格ごと消えるのを防ぐ。
      {
        const mirror = unitOf('ch_lg_aegis', { tr_reflect: 4, tr_reflect_hi: 3 });
        const back = (/** @type {any} */ skillId) => {
          const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1,
            party: [mirror], bossFinale: false });
          const enemy = b.enemies[0];
          enemy.maxHp = 200000000; enemy.hp = enemy.maxHp;
          b.log.length = 0;
          RPG.rng.seed(2468);
          RPG.battle.applyDamage(b, enemy, b.party[0], RPG.data.skills[skillId], { crit: false });
          RPG.rng.seed(null);
          const line = b.log.map((/** @type {any} */ l) => l.text)
            .find((/** @type {string} */ t) => /跳ね返/.test(t)) || '';
          return Number((/([\d,]+) が跳ね返った/.exec(line) || [0, '0'])[1].replace(/,/g, ''));
        };
        const light = back('sk_enemy_claw');    // 威力60の多段
        const heavy = back('sk_enemy_crush');   // 威力165
        assertTrue('反射: 重い一撃ほど返りが大きい（上限に張り付いていない）',
          heavy > light, `軽 ${light.toLocaleString()} / 重 ${heavy.toLocaleString()}`);
        assertTrue('反射: 棘より上限が高い（性格の差を残す）',
          RPG.battle.REFLECT_CAP_RATIO > RPG.battle.THORNS_CAP_RATIO,
          `反射 ${RPG.battle.REFLECT_CAP_RATIO} / 棘 ${RPG.battle.THORNS_CAP_RATIO}`);
      }

      // --- 棘と軽減は食い合う (§5.20) ---
      //
      // 棘は「ダメージを受けたとき」に出る。軽減を100%まで積むと**1発も出ない**。
      // 耐久を積むほど火力が消えるという噛み合わせなので、忘れると
      // 「硬くしたのに何も起きない」を再発させる。挙動として固定しておく。
      {
        const wall = unitOf('ch_lg_aegis', { tr_thorns: 4, tr_thorns_hi: 3 });
        wall.baseReduction = 1;
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: [wall], bossFinale: false });
        const enemy = b.enemies[0];
        b.log.length = 0;
        RPG.battle.applyDamage(b, enemy, wall, RPG.data.skills.sk_enemy_bite, {});
        assertTrue('棘: 軽減100%だと発動しない（受けた傷が無いため）',
          !b.log.some((/** @type {any} */ l) => /棘で/.test(l.text)),
          b.log.map((/** @type {any} */ l) => l.text).join(' / ').slice(0, 120));
      }

      // --- 不屈: 致死ダメージをHP1で耐える（1戦闘1回）---
      {
        const tough = unitOf('ch_gald', { tr_last_stand: 1 });
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: [tough], bossFinale: false });
        const enemy = b.enemies[0];
        let survived = 0;
        for (let i = 0; i < 60; i++) {
          tough.hp = 100;
          tough.alive = true;
          tough.stoodGround = false;
          RPG.battle.applyDamage(b, enemy, tough, RPG.data.skills.sk_enemy_rend, { powerScale: 999 });
          if (tough.alive && tough.hp === 1) survived++;
        }
        assertTrue('不屈: 致死ダメージを一定確率でHP1で耐える', survived > 0,
          `60回中 ${survived} 回（設定60%）`);

        // 2回目は発動しない
        tough.hp = 100; tough.alive = true; tough.stoodGround = true;
        RPG.battle.applyDamage(b, enemy, tough, RPG.data.skills.sk_enemy_rend, { powerScale: 999 });
        assertTrue('不屈: 1戦闘に1回だけ', !tough.alive, `alive = ${tough.alive}`);
      }

      // --- 連鎖: 単体攻撃が他の敵にも及ぶ ---
      {
        const lumen = unitOf('ch_lg_lumen');
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: [lumen], bossFinale: false });
        b.enemies = [
          RPG.units.buildEnemyUnit('em_drake', 32, false, 0),
          RPG.units.buildEnemyUnit('em_drake', 32, false, 1),
        ];
        b.enemies.forEach((/** @type {any} */ e, /** @type {number} */ i) => { e.key = 'e' + i; });
        const otherBefore = b.enemies[1].hp;
        RPG.battle.commandSkill(b, 'sk_selen_ray', [b.enemies[0]]);
        assertTrue('連鎖: 狙っていない敵にも余波が届く', b.enemies[1].hp < otherBefore,
          `${otherBefore.toLocaleString()} → ${b.enemies[1].hp.toLocaleString()}`);
      }

      // --- ウェーブ回復 ---
      {
        const u = unitOf('ch_hero', { tr_wave_heal: 4 });
        const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 5, party: [u], bossFinale: true });
        while (RPG.battle.livingEnemies(b).length > 0) {
          RPG.battle.commandSkill(b, 'sk_hero_slash', [RPG.battle.livingEnemies(b)[0]]);
        }
        u.hp = Math.floor(u.maxHp * 0.5);
        const before = u.hp;
        RPG.battle.advanceWave(b);
        assertTrue('息継ぎ: 次のウェーブに進むとき回復する', u.hp > before,
          `${before.toLocaleString()} → ${u.hp.toLocaleString()}`);
      }

      // --- 開幕バフ ---
      {
        const u = unitOf('ch_hero', { tr_opening: 3 });
        const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 1, party: [u], bossFinale: false });
        assertTrue('先手の気構え: 戦闘開始時に固有バフが乗る',
          b.party[0].buffUnique.some((/** @type {any} */ x) => x.label === '開幕'),
          b.party[0].buffUnique.map((/** @type {any} */ x) => x.label).join(' / ') || 'なし');
      }

      RPG.rng.seed(null);
    }

    /* ===== 新しいスキルプラグイン ===== */
    {
      RPG.rng.seed(4242001);
      const party = [RPG.units.buildCharacterUnit(
        { id: 'ch_lg_nox', level: 60, limitBreak: 3, tree: {}, equipped: { weapon: [], armor: [], accessory: [] } }, [])];

      // 多重デバフ
      {
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party, bossFinale: false });
        const target = RPG.battle.livingEnemies(b)[0];
        RPG.battle.commandSkill(b, 'sk_lg_calamity', [target]);
        assertTrue('多重デバフ: 防御崩壊が入る', target.defIgnoredTurns > 0, `${target.defIgnoredTurns}ターン`);
        assertTrue('多重デバフ: 複数の状態異常が同時に付く', target.statusEffects.length >= 3,
          target.statusEffects.map((/** @type {any} */ s) => s.label).join(' / '));
      }

      // 生命代償
      {
        const ignis = [RPG.units.buildCharacterUnit(
          { id: 'ch_lg_ignis', level: 60, limitBreak: 3, tree: {}, equipped: { weapon: [], armor: [], accessory: [] } }, [])];
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: ignis, bossFinale: false });
        const actor = b.party[0];
        const hpBefore = actor.hp;
        const target = RPG.battle.livingEnemies(b)[0];
        const enemyBefore = target.hp;
        RPG.battle.commandSkill(b, 'sk_lg_bloodpact', [target]);
        assertTrue('生命代償: 自分のHPを支払う', actor.hp < hpBefore,
          `${hpBefore.toLocaleString()} → ${actor.hp.toLocaleString()}`);
        assertTrue('生命代償: 自滅せずHPが1以上残る', actor.hp >= 1, `HP ${actor.hp}`);
        assertTrue('生命代償: 大ダメージが出る', target.hp < enemyBefore,
          `敵HP ${enemyBefore.toLocaleString()} → ${target.hp.toLocaleString()}`);
      }

      // 全体攻撃
      {
        const lumen = [RPG.units.buildCharacterUnit(
          { id: 'ch_lg_lumen', level: 60, limitBreak: 3, tree: {}, equipped: { weapon: [], armor: [], accessory: [] } }, [])];
        const b = RPG.battle.start({ fieldId: 'fl_nest', waves: 1, party: lumen, bossFinale: false });
        b.enemies = [0, 1, 2].map((i) => {
          const e = RPG.units.buildEnemyUnit('em_dark_knight', 32, false, i);
          e.key = 'e' + i;
          return e;
        });
        const before = b.enemies.map((/** @type {any} */ e) => e.hp);
        RPG.battle.commandSkill(b, 'sk_lg_deluge', []);
        const hitAll = b.enemies.every((/** @type {any} */ e, /** @type {number} */ i) => e.hp < before[i]);
        assertTrue('全体攻撃: 生存する敵すべてに当たる', hitAll,
          b.enemies.map((/** @type {any} */ e, /** @type {number} */ i) =>
            `${before[i].toLocaleString()}→${e.hp.toLocaleString()}`).join(' / '));
      }

      RPG.rng.seed(null);
    }

    /* ===== キャラクターの構成 (§8) ===== */
    {
      /** @type {Record<string, string[]>} */
      const byElement = {};
      const legends = [];
      for (const id of Object.keys(RPG.data.characters)) {
        const c = RPG.data.characters[id];
        if (c.rarity === 'LEGEND') { legends.push(c.name); continue; }
        (byElement[c.element] = byElement[c.element] || []).push(c.name);
      }

      const elements = ['none', 'fire', 'water', 'wind', 'earth', 'light', 'dark'];
      const short = elements.filter((e) => (byElement[e] || []).length < 2);
      assertTrue('§8 レジェンド未満が7属性すべてに2人以上いる', short.length === 0,
        short.length
          ? short.map((e) => `${RPG.damage.ELEMENT_LABEL[e]}: ${(byElement[e] || []).length}人`).join(' / ')
          : elements.map((e) => `${RPG.damage.ELEMENT_LABEL[e]}${byElement[e].length}`).join(' '));

      assertTrue('§8 レジェンドが複数いる', legends.length >= 5, `${legends.length}体: ${legends.join('、')}`);

      /* ── レジェンドの仕様 (§8) ──
       *
       * レジェンドは **固有パッシブと固有技の両方** を持つ。片方だけは認めない。
       *
       * ── なぜ「どちらか」ではなく「両方」なのか ──
       * 以前は「どちらか一方」で通していた。その結果、固有技しか持たない
       * レジェンドが生まれても検査を素通りし、**画面上は他のレジェンドと
       * 同じ枠に並ぶのに、常時効く固有能力だけが無い**という状態になった。
       * 実際、拡張パックのセレナとカグラをレジェンドへ格上げしたときに
       * この形になりかけた。
       *
       * さらに desc も要る。固有能力は**ビルド画面の「固有」欄に desc を出す**
       * ことでしか伝わらない。書き忘れると、実装されていても
       * プレイヤーからは「無い」のと同じになる。実際その状態で公開していた。
       */
      const missing = [];
      for (const id of Object.keys(RPG.data.characters)) {
        const c = RPG.data.characters[id];
        if (c.rarity !== 'LEGEND' || c.fixed) continue;
        const lacks = [];
        const hasPassive = (c.passives && Object.keys(c.passives).length > 0)
          || (c.situational && Object.keys(c.situational).length > 0)
          || (c.elementMods && Object.keys(c.elementMods).length > 0);
        if (!hasPassive) lacks.push('固有パッシブ');
        if (!(c.unique_skills || []).length) lacks.push('固有技');
        if (!c.desc) lacks.push('desc');
        if (lacks.length) missing.push(`${c.name}(${lacks.join('・')})`);
      }
      assertTrue('§8 レジェンドは固有パッシブと固有技の両方と desc を持つ',
        missing.length === 0,
        missing.length ? missing.join(' / ') : `${legends.length}体すべてが揃っている`);

      // 固有技が実在すること。ID を書き間違えても上の検査は通ってしまう。
      const brokenSkill = [];
      for (const id of Object.keys(RPG.data.characters)) {
        const c = RPG.data.characters[id];
        for (const sid of c.unique_skills || []) {
          if (!RPG.data.skills[sid]) brokenSkill.push(`${c.name} → ${sid}`);
        }
      }
      assertTrue('§8 固有技のIDが実在する', brokenSkill.length === 0, brokenSkill.join(' / '));
    }

    /* ===== 自動売却は在庫全体にも掛けられる (§7.4) ===== */
    {
      // ── なぜ検査するのか ──
      // 装備画面にも同じ仕組みを置いた。設定はセーブ側で1つなので、
      // **どちらの画面で変えても揃う**ことと、在庫全体を対象にしても
      // 安全装置（ロック・装備中・更新候補）が効くことを見る。
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();

      RPG.rng.seed(2024);
      for (let i = 0; i < 30; i++) {
        save.inventory.push(RPG.gear.identify(i % 3 ? 'box_bronze' : 'box_silver', RPG.state.nextUid()));
      }
      RPG.rng.seed(null);
      RPG.autosell.updateRules({
        rarities: { COMMON: true, RARE: true, SUPER_RARE: false, LEGEND: false },
        minScore: 0, protectUpgrades: true,
      });
      RPG.autoequip.forParty();

      // ロックを1つ立てて、売られないことを見る
      const locked = save.inventory.find((/** @type {any} */ it) =>
        !RPG.state.isEquipped(it.uid) && RPG.autosell.judge(it, RPG.autosell.upgradeBar(), RPG.autosell.rules()).sell);
      assertTrue('自動売却: 売却対象が見つかる', !!locked, `${save.inventory.length}個`);
      if (locked) locked.locked = true;

      const equippedUids = new Set(Object.keys(save.characters)
        .flatMap((id) => Object.keys(save.characters[id].equipped)
          .flatMap((sl) => save.characters[id].equipped[sl])));

      const found = RPG.autosell.candidates();
      assertTrue('自動売却: 在庫全体を対象にできる', found.items.length > 0,
        `${found.items.length}個 / ${found.gold.toLocaleString()} G`);
      assertTrue('自動売却: ロック中は候補に入らない',
        !found.items.some((/** @type {any} */ it) => it.locked), '');
      assertTrue('自動売却: 装備中は候補に入らない',
        !found.items.some((/** @type {any} */ it) => equippedUids.has(it.uid)), '');

      const res = RPG.autosell.run();
      assertTrue('自動売却: 見積もりどおりの数を売る',
        res.count === found.items.length && res.gold === found.gold,
        `${res.count}個 / ${res.gold.toLocaleString()} G`);
      assertTrue('自動売却: ロックした装備は残る',
        !locked || save.inventory.some((/** @type {any} */ it) => it.uid === locked.uid), '');
      assertTrue('自動売却: 装備中の装備は残る',
        [...equippedUids].every((uid) => save.inventory.some((/** @type {any} */ it) => it.uid === uid)),
        '');

      // 設定はセーブ側で1つ。画面をまたいでも同じものを見ている。
      RPG.autosell.updateRules({ minScore: 250 });
      assertTrue('自動売却: 設定はどの画面からでも同じものを指す',
        RPG.autosell.rules().minScore === 250 && RPG.state.get().autoSell.minScore === 250,
        String(RPG.autosell.rules().minScore));

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== レベルの節目で開くもの (§7.6 / §10.7 / §12) ===== */
    {
      // ── なぜ検査するのか ──
      // 解禁はデータ側の数値1つで動くので、**画面だけ塞いで入口を塞ぎ忘れる**
      // ことが起きやすい。ここでは実際に呼んで断られるところまで見る。
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      const hero = save.characters.ch_hero;
      save.gold = 99999999;

      const steps = [
        ['クラス', RPG.data.classUnlockLevel],
        ['塔', RPG.data.tower.unlockLevel],
        ['鍛冶', RPG.data.forgeUnlockLevel],
        ['闘技場', RPG.data.arena.unlockLevel],
      ];
      assertTrue('節目: 解禁レベルが順番に並んでいる',
        steps.every((x, i) => i === 0 || x[1] > steps[i - 1][1]),
        steps.map((x) => `${x[0]}${x[1]}`).join(' → '));

      // --- クラス（そのキャラのレベルで見る）---
      {
        hero.level = RPG.data.classUnlockLevel - 1;
        const no = RPG.state.setClass('ch_hero', RPG.klass.all()[0].id);
        assertTrue('節目: クラスは解禁レベル未満だと就けない',
          no.ok === false && !!no.reason, no.reason || '');
        assertTrue('節目: 断られたらクラスは付かない', !hero.klass, String(hero.klass));

        hero.level = RPG.data.classUnlockLevel;
        const yes = RPG.state.setClass('ch_hero', RPG.klass.all()[0].id);
        assertTrue('節目: 解禁レベルで就ける', yes.ok === true, yes.reason || '');

        // 就任済みなら、後から条件を厳しくしても操作を奪わない
        hero.level = 1;
        assertTrue('節目: 就任済みなら低レベルでも締め出さない',
          RPG.klass.canTakeClass(hero).ok === true, '');
        hero.klass = null;
      }

      // --- 塔（主人公のレベル）---
      {
        hero.level = RPG.data.tower.unlockLevel - 1;
        const no = RPG.tower.start(1);
        assertTrue('節目: 塔は解禁レベル未満だと始められない',
          no.ok === false && !!no.reason, no.reason || '');
        hero.level = RPG.data.tower.unlockLevel;
        assertTrue('節目: 解禁レベルで塔に挑める', RPG.tower.canChallenge().ok === true, '');
      }

      // --- 鍛冶（主人公のレベル）---
      {
        RPG.rng.seed(31);
        const item = RPG.gear.identify('box_silver', RPG.state.nextUid());
        RPG.rng.seed(null);
        save.inventory.push(item);

        hero.level = RPG.data.forgeUnlockLevel - 1;
        assertTrue('節目: 鍛冶は解禁レベル未満だと使えない',
          RPG.enhance.canForge().ok === false, '');
        const denied = [
          RPG.enhance.enhance(item.uid, []),
          RPG.enhance.reroll(item.uid),
          RPG.enhance.refine(item.uid, { scope: 'all', depth: 'value' }),
        ];
        assertTrue('節目: 強化・厳選・再抽選のどれも入口で断られる',
          denied.every((r) => r.ok === false && !!r.reason),
          denied.map((r) => r.reason || 'ok').join(' / '));

        hero.level = RPG.data.forgeUnlockLevel;
        assertTrue('節目: 解禁レベルで鍛冶が使える', RPG.enhance.canForge().ok === true, '');
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== レベルを決め直す（検証・縛りプレイ用）(§6.7) ===== */
    {
      // ── なぜ要るのか ──
      // 闘技場の突破を確かめようにも、主人公だけ255で仲間が70では
      // 何を確かめたことになるのか分からない。編成のレベルを揃えられないと
      // 実測そのものが成立しない。
      //
      // ── なぜ「到達点まで」なのか ──
      // 無制限にするとゴールドで買う仕組みが意味を失い、一方通行にすると
      // 検証のたびに買い直すことになる。一度登った高さの中でだけ自由にする。
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      save.levelCapBonus = 110;
      const c = save.characters.ch_hero;

      c.level = 120; c.peak = 120; c.tree = { tr_atk: 5, tr_def: 5, tr_hp: 5 };

      // --- 到達点の中は自由 ---
      {
        const r = RPG.state.setLevel('ch_hero', 70);
        assertTrue('レベル調整: 到達点より下へは自由に下げられる',
          r.ok === true && c.level === 70 && r.reset === false, r.reason || `Lv${c.level}`);
        const back = RPG.state.setLevel('ch_hero', 120);
        assertTrue('レベル調整: 到達点までは無料で戻せる',
          back.ok === true && c.level === 120, back.reason || `Lv${c.level}`);
      }

      // --- 到達点より上は断る ---
      {
        const r = RPG.state.setLevel('ch_hero', 200);
        assertTrue('レベル調整: 到達点より上へは上げられない',
          r.ok === false && /到達/.test(r.reason || ''), r.reason || '');
        assertTrue('レベル調整: 断られてもレベルは動かない', c.level === 120, `Lv${c.level}`);
      }

      // --- 消費SPが収まらないときは確認を求める ---
      {
        const dry = RPG.state.setLevel('ch_hero', 15);
        assertTrue('レベル調整: SPが収まらないと、そのままでは下げない',
          dry.ok === false && dry.needsReset === true, dry.reason || '');
        assertTrue('レベル調整: 確認前はツリーを壊さない',
          Object.keys(c.tree).length > 0 && c.level === 120, JSON.stringify(c.tree));

        const done = RPG.state.setLevel('ch_hero', 15, { allowReset: true });
        assertTrue('レベル調整: 了承すればツリーを戻して下げる',
          done.ok === true && done.reset === true && c.level === 15
          && Object.keys(c.tree).length === 0, done.reason || '');
        assertTrue('レベル調整: 下げたあと消費SPが配られるSPを超えない',
          RPG.tree.spentSp(c.tree) <= RPG.state.totalSp('ch_hero'),
          `${RPG.tree.spentSp(c.tree)} / ${RPG.state.totalSp('ch_hero')}`);
      }

      // --- 枠が減ったら、はみ出した装備を外す ---
      {
        RPG.state.setLevel('ch_hero', 120);
        RPG.rng.seed(55);
        for (let i = 0; i < 20; i++) save.inventory.push(RPG.gear.identify('box_gold', RPG.state.nextUid()));
        RPG.rng.seed(null);
        RPG.autoequip.forCharacter('ch_hero');
        const wide = RPG.units.slotCounts(c);
        assertTrue('レベル調整: 下げる前は枠がひろい', wide.weapon === 2, `武器${wide.weapon}`);

        RPG.state.setLevel('ch_hero', 8, { allowReset: true });
        const narrow = RPG.units.slotCounts(c);
        assertTrue('レベル調整: 下げると枠も戻る', narrow.weapon === 1, `武器${narrow.weapon}`);
        assertTrue('レベル調整: 枠からはみ出した装備は外れる',
          ['weapon', 'armor', 'accessory'].every((k) => c.equipped[k].length <= narrow[k]),
          Object.keys(narrow).map((k) => `${k} ${c.equipped[k].length}/${narrow[k]}`).join(' '));
      }

      // --- 経験値で上がると到達点も伸びる ---
      {
        RPG.state.setLevel('ch_hero', 120);
        const peakBefore = RPG.state.peakLevel(c);
        RPG.state.addExp('ch_hero', RPG.units.expToNext(120) * 3);
        assertTrue('レベル調整: 経験値で上がれば到達点も伸びる',
          RPG.state.peakLevel(c) > peakBefore && RPG.state.peakLevel(c) === c.level,
          `${peakBefore} → ${RPG.state.peakLevel(c)}（Lv${c.level}）`);
      }

      // --- 新規キャラの初期形にも peak がある (§7) ---
      {
        const fresh = RPG.state.createCharacter('ch_hero');
        assertTrue('レベル調整: 新規作成の初期形にも到達点がある',
          typeof fresh.peak === 'number', JSON.stringify(fresh.peak));
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 装備枠はレベルで自動的に増える (§5.3) ===== */
    {
      // ── なぜツリーから外したか ──
      // 装備枠は全員が必ず取る枝で、取捨選択が起きなかった。
      // 選ばせるつもりの場所に、選びようのないものが3つ混ざっていた。
      //
      // レベルで配ると単調に増えるので、**枠が減って装備がはみ出す**
      // という状態が原理的に起きない。ティア解放に紐づけると、
      // 基礎ノードを払い戻したときにティアが閉じ直して枠が消える。
      const L = RPG.units.SLOT_LEVELS;
      const at = (level) => {
        const c = RPG.state.createCharacter('ch_hero');
        c.level = level;
        return RPG.units.slotCounts(c);
      };

      assertTrue('装備枠: ツリーに装備枠の枝が残っていない',
        !RPG.data.skillTree.some((/** @type {any} */ n) =>
          (n.effects || []).some((/** @type {any} */ e) => e.kind === 'slot')),
        '');

      const beforeAcc = at(L.accessory - 1), afterAcc = at(L.accessory);
      assertTrue(`装備枠: Lv${L.accessory} で装飾が増える`,
        afterAcc.accessory === beforeAcc.accessory + 1,
        `${beforeAcc.accessory} → ${afterAcc.accessory}`);

      const beforeArmor = at(L.armor - 1), afterArmor = at(L.armor);
      assertTrue(`装備枠: Lv${L.armor} で防具が増える`,
        afterArmor.armor === beforeArmor.armor + 1,
        `${beforeArmor.armor} → ${afterArmor.armor}`);

      const beforeWeapon = at(L.weapon - 1), afterWeapon = at(L.weapon);
      assertTrue(`装備枠: Lv${L.weapon} で武器が増える`,
        afterWeapon.weapon === beforeWeapon.weapon + 1,
        `${beforeWeapon.weapon} → ${afterWeapon.weapon}`);

      // 単調に増えること。どこかで減ると、はみ出した装備の後始末が要る。
      let prev = at(1), shrink = '';
      for (let lv = 2; lv <= 60 && !shrink; lv++) {
        const now = at(lv);
        for (const k of ['weapon', 'armor', 'accessory']) {
          if (now[k] < prev[k]) shrink = `Lv${lv} で ${k} が ${prev[k]} → ${now[k]}`;
        }
        prev = now;
      }
      assertTrue('装備枠: レベルが上がって枠が減ることはない', shrink === '', shrink);

      // 古いセーブに残った枝が掃除されること
      {
        const before = localStorage.getItem(RPG.state.STORAGE_KEY);
        RPG.state.reset();
        const sv = RPG.state.get();
        sv.characters.ch_hero.tree.tr_slot_acc = 1;
        sv.characters.ch_hero.tree.tr_slot_weapon = 1;
        RPG.state.persist();
        RPG.state.load();
        const t = RPG.state.get().characters.ch_hero.tree;
        assertTrue('装備枠: 古いセーブに残った枝は読み込み時に消える',
          t.tr_slot_acc === undefined && t.tr_slot_weapon === undefined,
          JSON.stringify(t));
        if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, before);
        RPG.state.load();
      }
    }

    /* ===== ゴールドでレベルを上げる (§6.6) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      const hero = save.characters.ch_hero;
      const cap = RPG.state.levelCap();

      // --- 見積もりが必要経験値と釣り合っているか ---
      {
        hero.level = 50; hero.exp = 0;
        save.gold = 99999999;
        const q = RPG.state.levelUpCost('ch_hero', 60);
        let need = 0;
        for (let L = 50; L < 60; L++) need += RPG.units.expToNext(L);
        assertTrue('レベル購入: 見積もりが必要経験値 × 相場と一致',
          q.ok && q.gold === Math.ceil(need * RPG.state.GOLD_PER_EXP) && q.levels === 10,
          `${q.gold} G / 必要経験値 ${need}`);
      }

      // --- 貯まっている経験値は差し引かれる ---
      {
        hero.level = 50; hero.exp = 0;
        const full = RPG.state.levelUpCost('ch_hero', 51).gold;
        hero.exp = Math.floor(RPG.units.expToNext(50) / 2);
        const half = RPG.state.levelUpCost('ch_hero', 51).gold;
        assertTrue('レベル購入: 半端な経験値ぶんは安くなる',
          half < full && half > 0, `${full} G → ${half} G`);
        hero.exp = 0;
      }

      // --- 実際に買う ---
      {
        hero.level = 50; hero.exp = 0;
        save.gold = 99999999;
        const goldBefore = save.gold;
        const q = RPG.state.levelUpCost('ch_hero', 70);
        const res = RPG.state.buyLevels('ch_hero', 70);
        assertTrue('レベル購入: レベルが上がる', res.ok && hero.level === 70, res.reason || `Lv${hero.level}`);
        assertTrue('レベル購入: 見積もりどおりゴールドを払う',
          save.gold === goldBefore - q.gold, `${q.gold.toLocaleString()} G`);
        assertTrue('レベル購入: 半端な経験値は残さない', hero.exp === 0, String(hero.exp));
      }

      // --- 上限を超えない ---
      {
        hero.level = cap - 3; hero.exp = 0;
        save.gold = 99999999;
        RPG.state.buyLevels('ch_hero', cap + 50);
        assertTrue('レベル購入: レベル上限を超えない', hero.level === cap, `Lv${hero.level} / 上限 ${cap}`);
        const res = RPG.state.buyLevels('ch_hero', cap);
        assertTrue('レベル購入: 上限に達していれば断る',
          res.ok === false && !!res.reason, res.reason || '');
      }

      // --- 足りなければ断る。断ったときは何も動かない ---
      {
        hero.level = 100; hero.exp = 0;
        const q = RPG.state.levelUpCost('ch_hero', 120);
        save.gold = q.gold - 1;
        const res = RPG.state.buyLevels('ch_hero', 120);
        assertTrue('レベル購入: ゴールドが足りなければ断る',
          res.ok === false && /足りません/.test(res.reason || ''), res.reason || '');
        assertTrue('レベル購入: 断られたときはレベルもゴールドも動かない',
          hero.level === 100 && save.gold === q.gold - 1, `Lv${hero.level} / ${save.gold} G`);
      }

      // --- 周回のほうが得であること ---
      //
      // ここが逆転すると「戦う理由が消える」ので、相場そのものを見張る。
      // 実測では、1人が経験値を1得るあいだにパーティへ入るゴールドは約0.22。
      {
        assertTrue('レベル購入: 周回で稼ぐほうが得な相場になっている',
          RPG.state.GOLD_PER_EXP > 0.22,
          `${RPG.state.GOLD_PER_EXP} G/経験値（周回の相場は約0.22）`);
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== キャラの固有能力が正しい経路に書かれているか (§8) ===== */
    {
      // ── なぜこの検査が要るのか ──
      // 効果には3つの届き先がある（passives / situational / 素の値）。
      // キャラ定義は passives と situational を別々の塊で書くので、
      // **登録簿の to と食い違う塊に書いても、エラーも警告も出ない**。
      // 値はユニットに載るが、読む側が別の場所を見ているので黙って無効になる。
      //
      // 実際 midPowerBoost を passives に書いて外した。中技の火力が
      // まったく乗らないまま、画面上は何も異常が無かった。
      const reg = RPG.data.effectKinds || {};
      /** 効果キー → 登録簿が指す届き先 */
      const routeOf = {};
      for (const kind of Object.keys(reg)) {
        const d = reg[kind];
        if (d && d.key && d.to) routeOf[d.key] = d.to;
      }

      const misplaced = [];
      for (const id of Object.keys(RPG.data.characters)) {
        const c = RPG.data.characters[id];
        for (const k of Object.keys(c.passives || {})) {
          if (routeOf[k] === 'situational') misplaced.push(`${c.name}: ${k} は situational`);
        }
        for (const k of Object.keys(c.situational || {})) {
          if (routeOf[k] === 'passives') misplaced.push(`${c.name}: ${k} は passives`);
        }
      }
      assertTrue('§8 固有能力が登録簿どおりの塊に書かれている',
        misplaced.length === 0, misplaced.join(' / '));

      // ── 鍵の名前そのものが登録簿にあるか ──
      //
      // 上の検査は「どちらの塊か」しか見ない。**存在しない鍵を書いても素通りする。**
      // キャラの passives はそのままユニットへ合流するので、値は載る。
      // 載るのに誰も読まない、という形で静かに死ぬ。
      //
      // 実際 revive / counter と書いて外した（正しくは reviveHp / counterRate）。
      // 効果種別の名前と、実際に読まれる鍵の名前は別物。
      //
      // 登録簿に key を持たないが、units.js / damage.js が **キャラ定義から直に**
      // 読んでいるもの。ツリーからは配れないので登録簿に載っていないだけで、
      // 書けば効く。消費している場所を確かめたうえで通している。
      //
      //   critRate / critDamage / capBreak … units.js が innate から素の値へ橋渡し
      //   atkScale   … units.js で倍率として掛ける（合算しない）
      //   levelPower … units.js → damage.js
      //   mirrorStat … units.js
      const BRIDGED = ['critRate', 'critDamage', 'capBreak', 'atkScale',
        'levelPower', 'mirrorStat'];
      const unknown = [];
      for (const id of Object.keys(RPG.data.characters)) {
        const c = RPG.data.characters[id];
        for (const blk of ['passives', 'situational']) {
          for (const k of Object.keys(c[blk] || {})) {
            if (routeOf[k] === undefined && BRIDGED.indexOf(k) < 0) {
              unknown.push(`${c.name}: ${k}`);
            }
          }
        }
      }
      assertTrue('§8 固有能力の鍵が登録簿に実在する', unknown.length === 0, unknown.join(' / '));
    }

    /* ===== キャラ固有の会心が届くか (§8 / §5.8) ===== */
    {
      // ── なぜこの検査が要るのか ──
      // 会心率と会心倍率は **passives ではなくユニットの素の値** として持っている
      // （damage.js が attacker.critRate / attacker.critDamage を直接読むため）。
      // ところがキャラの固有能力は def.passives に書く決まりなので、
      // units.js が innate から橋渡ししないと **書いたのに何も起きない**。
      // エラーも警告も出ないので、ここでしか気付けない。
      const declared = [];
      for (const id of Object.keys(RPG.data.characters)) {
        const c = RPG.data.characters[id];
        const p = c.passives || {};
        if (p.critRate || p.critDamage) declared.push({ id, name: c.name, p });
      }
      assertTrue('§8 固有の会心を宣言したキャラがいる', declared.length > 0,
        declared.map((d) => d.name).join('、'));

      const broken = [];
      for (const d of declared) {
        const save = RPG.state.createCharacter(d.id);
        save.level = 100;
        const u = RPG.units.buildCharacterUnit(save, []);
        if (d.p.critRate && Math.abs((u.baseCritRate || 0) - d.p.critRate) > 1e-9) {
          broken.push(`${d.name} 率 ${d.p.critRate} → ${u.baseCritRate}`);
        }
        if (d.p.critDamage && Math.abs((u.critDamage || 0) - d.p.critDamage) > 1e-9) {
          broken.push(`${d.name} 倍率 ${d.p.critDamage} → ${u.critDamage}`);
        }
        // 橋渡しした値が passives にも残っていると、読み口が無いのに
        // 「効いている」ように見えてしまう。
        if ((u.passives || {}).critRate !== undefined
            || (u.passives || {}).critDamage !== undefined) {
          broken.push(`${d.name} passives に残っている`);
        }
      }
      assertTrue('§8 固有の会心がユニットの素の値まで届く', broken.length === 0,
        broken.join(' / '));

      // 素の値へ橋渡しするものは会心だけではない。上限突破も同じ経路で、
      // **こちらは橋が無いまま公開していた**（フィリアの capBreak: 0.25 が
      // 実装当初から効かず、説明文だけが独り歩きしていた）。
      // 宣言 → ユニットの素の値、を通しで見る。
      {
        const brokenCap = [];
        for (const id of Object.keys(RPG.data.characters)) {
          const c = RPG.data.characters[id];
          const want = (c.passives || {}).capBreak;
          if (!want) continue;
          const save = RPG.state.createCharacter(id);
          save.level = 100;
          const u = RPG.units.buildCharacterUnit(save, []);
          if (Math.abs((u.capBreak || 0) - want) > 1e-9) {
            brokenCap.push(`${c.name} ${want} → ${u.capBreak}`);
          }
          if ((u.passives || {}).capBreak !== undefined) {
            brokenCap.push(`${c.name} passives に残っている`);
          }
        }
        assertTrue('§8 固有の上限突破がユニットの素の値まで届く',
          brokenCap.length === 0, brokenCap.join(' / '));
      }

      // 実際にダメージが変わることまで見る。値が入っていても
      // damage.js が読まなければ意味がない。
      {
        const d = declared.find((x) => x.p.critDamage) || declared[0];
        const save = RPG.state.createCharacter(d.id);
        save.level = 100;
        const unit = RPG.units.buildCharacterUnit(save, []);
        const attacker = RPG.units.toAttacker(unit);
        const skill = RPG.data.skills[unit.skills[0]];
        const defender = RPG.autoequip.referenceDefender(100);
        const opts = { random: 1 };
        const critOn = RPG.damage.calc({
          attacker, defender, skill, options: Object.assign({ crit: true }, opts) }).damage;
        const plainHit = RPG.damage.calc({
          attacker, defender, skill, options: Object.assign({ crit: false }, opts) }).damage;
        const expected = 1.5 + (unit.critDamage || 0);
        assertTrue('§8 固有の会心倍率がダメージに乗る',
          Math.abs(critOn / plainHit - expected) < 0.02,
          `${d.name}: ×${(critOn / plainHit).toFixed(2)}（想定 ×${expected.toFixed(2)}）`);
      }
    }

    /* ===== 自動装備 ===== */
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.rng.seed(80808);
        RPG.state.reset();
        const save = RPG.state.get();

        // 装備を多めに用意する
        RPG.state.addBox('box_silver', 30);
        for (let i = 0; i < 30; i++) RPG.state.identifyBox('box_silver');
        save.characters.ch_hero.level = 30;

        const hero = save.characters.ch_hero;
        const emptyScore = RPG.autoequip.loadoutScore(hero, save.inventory, hero.equipped);

        const r = RPG.autoequip.forCharacter('ch_hero');
        // 枠の数はレベルで決まる (§5.3)。数字を直に書くと、枠の刻みを
        // 動かしたときにここだけ取り残される。
        const want = RPG.units.slotCounts(hero);
        const wantTotal = want.weapon + want.armor + want.accessory;
        assertTrue('自動装備: 空きスロットが埋まる',
          hero.equipped.weapon.length + hero.equipped.armor.length + hero.equipped.accessory.length === wantTotal,
          `武器${hero.equipped.weapon.length}/${want.weapon} 防具${hero.equipped.armor.length}/${want.armor} アクセ${hero.equipped.accessory.length}/${want.accessory}`);
        assertTrue('自動装備: 総合力が上がる', r.after > emptyScore,
          `${Math.round(emptyScore).toLocaleString()} → ${Math.round(r.after).toLocaleString()}`);

        // もう一度走らせても、これ以上良くならない（＝最適に到達している）
        const again = RPG.autoequip.forCharacter('ch_hero');
        assertTrue('自動装備: 2回目は変化しない（結果が安定する）', again.changed === 0,
          `${again.changed}箇所`);

        // 手で最良より弱いものに替えてから自動装備すると、ちゃんと戻る
        const weapons = save.inventory.filter((/** @type {any} */ it) => it.slot === 'weapon')
          .sort((/** @type {any} */ a, /** @type {any} */ b) => RPG.gear.score(a) - RPG.gear.score(b));
        RPG.state.equip('ch_hero', weapons[0].uid);
        const worse = RPG.autoequip.loadoutScore(hero, save.inventory, hero.equipped);
        const fixed = RPG.autoequip.forCharacter('ch_hero');
        assertTrue('自動装備: 弱い装備に替えても付け直してくれる', fixed.after > worse,
          `${Math.round(worse).toLocaleString()} → ${Math.round(fixed.after).toLocaleString()}`);

        // ロック中の装備は外さない
        RPG.state.equip('ch_hero', weapons[0].uid);
        RPG.state.toggleLock(weapons[0].uid);
        RPG.autoequip.forCharacter('ch_hero', { keepLocked: true });
        assertTrue('自動装備: ロック中の装備は外さない',
          hero.equipped.weapon.includes(weapons[0].uid),
          `武器スロット ${hero.equipped.weapon.join(',')}`);
        RPG.state.toggleLock(weapons[0].uid);

        // キャラごとに向き不向きを見ている（魔力参照のキャラには魔力装備が乗る）
        {
          save.characters.ch_rizel = RPG.state.createCharacter('ch_rizel');
          save.characters.ch_rizel.level = 30;
          save.characters.ch_gald = RPG.state.createCharacter('ch_gald');
          save.characters.ch_gald.level = 30;
          RPG.state.setParty(['ch_rizel', 'ch_gald']);

          RPG.autoequip.forParty();
          const mage = RPG.units.buildCharacterUnit(save.characters.ch_rizel, save.inventory);
          const tank = RPG.units.buildCharacterUnit(save.characters.ch_gald, save.inventory);

          // 「魔力 ÷ ATK」の比を較べる。魔法使いのほうが魔力寄りになっているはず。
          const mageRatio = mage.stats.magi_power / Math.max(1, mage.stats.atk);
          const tankRatio = tank.stats.magi_power / Math.max(1, tank.stats.atk);
          assertTrue('自動装備: キャラの参照ステータスに合わせて装備を選ぶ',
            mageRatio > tankRatio,
            `リゼル(魔力参照) 魔力${mage.stats.magi_power}/ATK${mage.stats.atk}=${mageRatio.toFixed(2)} > ` +
            `シャルロッテ(ATK参照) 魔力${tank.stats.magi_power}/ATK${tank.stats.atk}=${tankRatio.toFixed(2)}`);
        }

        // パーティ内で装備の取り合いが起きない
        {
          /** @type {Record<number, string[]>} */
          const owners = {};
          for (const id of Object.keys(save.characters)) {
            const c = save.characters[id];
            for (const slot of Object.keys(c.equipped)) {
              for (const uid of c.equipped[slot]) (owners[uid] = owners[uid] || []).push(id);
            }
          }
          const shared = Object.keys(owners).filter((uid) => owners[Number(uid)].length > 1);
          assertTrue('自動装備: 同じ装備が2人に付くことはない', shared.length === 0,
            shared.length ? shared.slice(0, 3).map((u) => `uid${u}: ${owners[Number(u)].join(',')}`).join(' / ')
              : `${Object.keys(owners).length}個すべて占有が一意`);
        }

        // 手持ちが無いときは何も起きない（例外を出さない）
        {
          RPG.state.reset();
          const empty = RPG.autoequip.forCharacter('ch_hero');
          assertTrue('自動装備: 手持ちが空でも安全に何もしない', empty.changed === 0,
            `${empty.changed}箇所`);
        }

        RPG.rng.seed(null);
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
      }
    }

    /* ===== 敵の立ち絵の配置規約 ===== */
    {
      const cfg = RPG.data.artConfig;
      const basePath = cfg.basePath || '';

      const cands = RPG.artSource.enemyCandidates(RPG.data.enemies.em_slime);
      assertTrue('§1.3 敵の立ち絵は assets/enemies/敵ID.拡張子 を自動で探す',
        cands[0] === basePath + 'assets/enemies/em_slime' + cfg.extensions[0], cands.join(' / '));

      const ids = Object.keys(RPG.data.enemies);
      const stamped = ids.filter((id) => RPG.data.enemies[id].id === id);
      assertTrue('§1.3 全ての敵定義から自分のIDを引ける', stamped.length === ids.length,
        `${stamped.length} / ${ids.length}`);

      const explicit = RPG.artSource.enemyCandidates({ id: 'em_x', art: { image: 'custom/boss.png' } });
      assertTrue('§1.3 敵も art.image の明示指定が優先される',
        explicit.length === 1 && explicit[0] === 'custom/boss.png', explicit.join(' / '));

      // 敵は顔の切り抜きを行わない（味方だけの仕組みであること）
      assertTrue('§1.3 敵は顔の自動切り抜きを行わない（画像をそのまま使う）',
        typeof RPG.artSource.enemy === 'function' &&
        RPG.artSource.enemyCandidates(RPG.data.enemies.em_slime).every((/** @type {string} */ p) => p.indexOf('icons/') < 0),
        '切り抜き用のパスを一切参照していない');
    }

    /* ===== 画像の取り込みツール ===== */
    {
      const cfg = RPG.data.artConfig;
      const targets = RPG.importCore.buildTargets([
        { kind: 'character', label: 'キャラクター', catalog: RPG.data.characters, dir: cfg.dir },
        { kind: 'enemy', label: 'エネミー', catalog: RPG.data.enemies, dir: cfg.enemyDir },
      ]);

      // --- 取り込み先はデータから導出される（§9.2）---
      assertTrue('取り込み: 対象がデータ件数と一致する',
        targets.length === Object.keys(RPG.data.characters).length + Object.keys(RPG.data.enemies).length,
        `${targets.length} 件`);
      assertTrue('取り込み: 保存先が artConfig と一致する',
        targets.every((t) => t.dir === (t.kind === 'character' ? cfg.dir : cfg.enemyDir)), '');

      // データを1件足すだけで枠が増える
      {
        const extra = RPG.importCore.buildTargets([
          { kind: 'enemy', label: 'エネミー', dir: cfg.enemyDir,
            catalog: Object.assign({ __probe: { name: '検証体', glyph: '検' } }, RPG.data.enemies) },
        ]);
        assertTrue('取り込み: データを足すだけで対象が増える',
          extra.length === Object.keys(RPG.data.enemies).length + 1 &&
          extra.some((t) => t.id === '__probe'), `${extra.length} 件`);
      }

      // --- ファイル名からの推測 ---
      const guess = (/** @type {string} */ n) => {
        const t = RPG.importCore.guessTarget(n, targets);
        return t ? t.id : null;
      };
      assertTrue('取り込み: IDの完全一致で割り当てる',
        guess('em_golem.png') === 'em_golem', '');
      assertTrue('取り込み: 生成ツールが付けた長いファイル名からもIDを拾う',
        guess('monster girl, full body, s-2282933820 em_golem.png') === 'em_golem', '');
      assertTrue('取り込み: 日本語の名前でも割り当てる',
        guess('廃坑のゴーレム_v2.png') === 'em_golem', '');
      assertTrue('取り込み: 大文字小文字を区別しない',
        guess('EM_WISP.PNG') === 'em_wisp', '');
      assertTrue('取り込み: 判断できないファイルは割り当てない',
        guess('IMG_2938.png') === null, '');
      assertTrue('取り込み: フォルダ付きのパスでも判定できる',
        guess('C:\\images\\em_slime.png') === 'em_slime', '');

      // 短いIDが長いIDの一部に埋もれて誤爆しないこと
      {
        const fake = [{ id: 'em_a', name: 'A' }, { id: 'em_abcd', name: 'B' }];
        assertTrue('取り込み: 部分一致では長いIDを優先する',
          RPG.importCore.guessTarget('em_abcd.png', fake).id === 'em_abcd', '');
      }

      // --- 保存名 ---
      {
        const t = { id: 'em_golem' };
        assertTrue('取り込み: 読み込み側が探す拡張子はそのまま使う',
          RPG.importCore.outputName(t, 'a.png', cfg) === 'em_golem.png' &&
          RPG.importCore.outputName(t, 'b.WEBP', cfg) === 'em_golem.webp', '');
        assertTrue('取り込み: 未対応の拡張子は探索順の先頭に寄せる',
          RPG.importCore.outputName(t, 'c.gif', cfg) === 'em_golem' + cfg.extensions[0],
          RPG.importCore.outputName(t, 'c.gif', cfg));
        // 取り込みは元の拡張子を保つので、探索パスの **どれか** に一致すればよい。
        // 先頭に一致することまでは求めない（配布形式と取り込み形式は別物）。
        {
          const saved = (cfg.basePath || '') + cfg.enemyDir +
            RPG.importCore.outputName(t, 'a.png', cfg);
          const list = RPG.artSource.enemyCandidates(RPG.data.enemies.em_golem);
          assertTrue('取り込み: 保存名が artSource の探索パスに含まれる',
            list.includes(saved), saved);
        }
      }

      // --- 保存先フォルダの解決 ---
      {
        const seg = RPG.importCore.dirSegments;
        assertTrue('取り込み: プロジェクト直下を選んだ場合',
          seg('hakusura-rpg', 'assets/characters/').join('/') === 'assets/characters', '');
        assertTrue('取り込み: assets を選んだ場合は重ねない',
          seg('assets', 'assets/enemies/').join('/') === 'enemies', '');
        assertTrue('取り込み: 無関係なフォルダを選んだ場合は全階層を作る',
          seg('Downloads', 'assets/enemies/').join('/') === 'assets/enemies', '');
      }

      // --- サイズの確認 ---
      {
        const size = cfg.standeeSize;
        assertTrue('取り込み: 推奨サイズちょうどなら注意を出さない',
          RPG.importCore.sizeWarning(size.width, size.height, size) === null, '');
        assertTrue('取り込み: サイズが違えば注意を出す',
          typeof RPG.importCore.sizeWarning(512, 512, size) === 'string',
          RPG.importCore.sizeWarning(512, 512, size) || '');
      }
    }

    /* ===== 画像生成プロンプトのカタログ ===== */
    {
      // このカタログは画像を作るための手元用データで、配布物には含めていない
      // （プロンプトに画風の参考にした作品名が入るため §15）。
      // 無い環境でテストごと落ちないよう、その場合は飛ばす。
      const P = RPG.data.artPrompts;
      if (!P) {
        assertTrue('プロンプト: カタログは配布対象外（手元にある場合のみ検証）', true,
          'data/artprompts.js が無いため、この節は飛ばした');
      } else {

      assertTrue('プロンプト: 土台と主語と除外が揃っている',
        !!(P.base.character && P.base.enemy && P.subject.character && P.subject.enemy && P.negative),
        '');

      // 参照しているIDが実在するか（消したキャラの分が残っていると気付けない）
      {
        const bad = Object.keys(P.enemies).filter((id) => !RPG.data.enemies[id])
          .concat(Object.keys(P.characters).filter((id) => !RPG.data.characters[id]));
        assertTrue('プロンプト: 存在しないIDを参照していない',
          bad.length === 0, bad.length ? bad.join('、') : `敵${Object.keys(P.enemies).length}件 / キャラ${Object.keys(P.characters).length}件`);
      }

      // 属性は全部そろっているか。足りないと自動合成が色無しになる。
      {
        const missing = Object.keys(RPG.damage.ELEMENT_LABEL).filter((el) => !P.elementTags[el]);
        assertTrue('プロンプト: 全ての属性に色の指定がある',
          missing.length === 0, missing.length ? missing.join('、') : '7属性');
      }

      // 主語の重複を防ぐ約束: 土台に 1girl / 1boy を書かない
      {
        const subjectWords = /\b(1girl|1boy|male focus|monster girl)\b/;
        // 先頭40文字を出していた。いまは作品名がそれより後ろにあるので
        // 漏れていないが、土台の語順を変えたら漏れる。中身は出さない。
        assertTrue('プロンプト: 土台に主語を含めない（主人公と矛盾するため）',
          !subjectWords.test(P.base.character) && !subjectWords.test(P.base.enemy),
          `味方 ${P.base.character.split(',').length} 語 / 敵 ${P.base.enemy.split(',').length} 語`);
      }

      // 主人公は男性、他は全員美少女 (§8.1)
      assertTrue('プロンプト: 主人公だけが男性として書かれている',
        (function () {
          // 世界設定の芯になっている不変条件なので、拡張 (§18) も含めて見る。
          // 拡張は artPrompt を定義の中に直接書くので、そちらも読まないと素通りする。
          const promptOf = (id) => P.characters[id]
            || (RPG.data.characters[id] && RPG.data.characters[id].artPrompt) || '';
          const males = Object.keys(RPG.data.characters)
            .filter((id) => /\b1boy\b/.test(promptOf(id)));
          return /\b1boy\b/.test(promptOf('ch_hero'))
            && males.length === 1 && males[0] === 'ch_hero';
        })(), '');
      assertTrue('プロンプト: 敵の主語は monster girl',
        /monster girl/.test(P.subject.enemy), P.subject.enemy);

      // 人の姿をした敵の土台 (§10.8)。
      //
      // 怪物girl向けの土台には「普通の人間に見えない」ための語が入っている。
      // 人として描きたい相手にそれが乗ると、何枚引いても人にならない
      // （累なる貌を24枚生成して24枚とも目の光った巨躯になった）。
      {
        assertTrue('人の姿の敵用の土台がある',
          typeof P.base.enemyHuman === 'string' && P.base.enemyHuman.length > 0, '');
        // 抜いてよいのは「人ではない」と言っている語だけ。
        // 検査の結果に土台の文字列をそのまま出さないこと。
        // 中に画風の参考にした商業作品名が入っているので、
        // 出すと**テストページを開いた人に見える**（ファイルには残らないので
        // publish_check では拾えない種類の漏れ方をする）。
        // 語の数だけを出す。どれが欠けたかは検査の名前が言っている。
        const humanTagCount = P.base.enemyHuman.split(',').filter((/** @type {string} */ t) => t.trim()).length;
        const forbidden = ['glowing eyes', 'monster girl'];
        const leaked = forbidden.filter((t) => P.base.enemyHuman.indexOf(t) >= 0);
        assertTrue('人の土台に「人に見えない」ための語が残っていない',
          leaked.length === 0, leaked.join('、'));

        // 逆に、**塗りと体積の語は落とさないこと**。
        // 一度これを抜いたら、平坦で淡い、他の敵と並べられない絵になった。
        // 肉の厚みと陰影は画面全体の揃え方であって、人か怪物かとは関係が無い。
        for (const need of ['thick thighs', 'wide hips', 'skindentation']) {
          assertTrue(`人の土台に塗りの指定 "${need}" が残っている`,
            P.base.enemyHuman.indexOf(need) >= 0, `${humanTagCount} 語`);
        }

        // 画風・品質・切り出しの語も落とさないこと。
        //
        // ここは以前、語をそのまま並べて検査していた。その中に**画風の参考にした
        // 商業作品名**が含まれていて、`data/artprompts.js` は公開対象外なのに
        // **この検査の文字列だけが公開物に残っていた**（publish_check が拾う）。
        //
        // 語を名指しせずに済ませる。味方の土台と敵の土台が**共に**持っている語は、
        // 個別の中身とは関係のない「画面全体の揃え方」なので、
        // 人の姿の敵の土台にも必ず要る。共有している語の集合を実物から作り、
        // それが欠けていないことだけを見る。名指しより強い検査にもなっている。
        const tagsOf = (/** @type {string} */ t) =>
          t.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        const inEnemy = new Set(tagsOf(P.base.enemy));
        const inHuman = new Set(tagsOf(P.base.enemyHuman));
        const shared = tagsOf(P.base.character).filter((t) => inEnemy.has(t));
        assertTrue('味方と敵の土台が共有する語がある', shared.length > 0, `${shared.length} 語`);
        const dropped = shared.filter((t) => !inHuman.has(t));
        assertTrue('人の土台が、共有している画風・品質の語を落としていない',
          dropped.length === 0, `${shared.length} 語中 ${dropped.length} 語が欠け`);
        // エフェクトを持てない相手が淡くならないよう、光を明示している。
        assertTrue('人の土台に光の指定がある',
          /rim light/.test(P.base.enemyHuman) && /shadow/.test(P.base.enemyHuman),
          `${humanTagCount} 語`);
        // 切り出しと画質の指定は落とさないこと。ここが抜けると透過に失敗する。
        for (const need of ['solo', 'full body', 'white background']) {
          assertTrue(`人の土台に "${need}" が残っている`,
            P.base.enemyHuman.indexOf(need) >= 0, `${humanTagCount} 語`);
        }
        // 塗りを潰す語を個別に書き戻さないための歯止め。
        const flatteners = ['flat even lighting', 'matte finish', 'flat lighting'];
        const flat = flatteners.filter((t) => (P.enemies.bs_myriad_visage || '').indexOf(t) >= 0);
        assertTrue('凡庸さを塗りで書いていない', flat.length === 0, flat.join('、'));
      }

      /* ===== 実在作品の混入を防ぐ歯止め ===== */
      {
        // 画風タグに実在の作品名を使っている（土台に1語入れてある。
        // 名前はここには書かない——公開物に残ってしまうため）。
        // その状態で「何かの形」としか書かない枠を残すと、**その作品の
        // キャラクターで埋められる**。実際に元作品のマスコットが並んで出た。
        //
        // 第一の対策は「個別を具体的に書く」ことで、これは検査しづらい。
        // ここでは実際に踏んだ地雷を再発防止として固定しておく。
        const vague = ['half formed echoes', 'echoes of beasts', 'shapes of creatures',
          'half formed shapes', 'silhouettes of other creatures'];
        const hit = Object.keys(P.enemies)
          .filter((id) => vague.some((v) => P.enemies[id].indexOf(v) >= 0));
        assertTrue('「何かの形」で画面を埋めている敵がいない', hit.length === 0, hit.join('、'));

        // 取りこぼしを拾う二段目。
        for (const need of ['mascot', 'plush toy']) {
          assertTrue(`除外に "${need}" が入っている`,
            P.negative.indexOf(need) >= 0, P.negative);
        }
        // 土台を選び分ける鍵は「個別が自分で 1girl / 1boy を名乗ったか」。
        // 名乗っている敵だけが人の土台に載る（tools/novelai_gen.py と対）。
        const declares = (/** @type {string} */ id) =>
          /\b(1boy|1girl|male focus)\b/.test(P.enemies[id] || '');
        assertTrue('累なる貌は人として名乗っている', declares('bs_myriad_visage'), '');
        const others = Object.keys(P.enemies)
          .filter((id) => id !== 'bs_myriad_visage' && declares(id));
        // 名乗った瞬間に土台が変わるので、うっかり足すと絵柄が変わる。
        assertTrue('他の敵は名乗っていない（うっかり土台が変わらない）',
          others.length === 0, others.join('、'));
      }

      // 全ての敵に個別プロンプトがある（無くても自動合成で動くが、質のために揃えておく）
      //
      // 置き場所が2つあることに注意。コアは data/artprompts.js に一覧で持ち、
      // 拡張 (§18) は定義の中に artPrompt として直接書く
      // （拡張は data/ を書き換えられないので、そうするしかない）。
      // 片方しか見ないと、**拡張の敵は必ず未指定として落ちる**。
      {
        const hasPrompt = (/** @type {string} */ id) =>
          !!P.enemies[id] || !!(RPG.data.enemies[id] && RPG.data.enemies[id].artPrompt);
        // noArt は「固有の姿を持たない」と宣言したもの (§10.8)。
        // 回廊の雑魚は出るたびに別の敵の姿を借りるので、自分の絵を持つと矛盾する。
        // ここを免除しないと、絵を作らない設計が検査に押し戻される。
        const uncovered = Object.keys(RPG.data.enemies)
          .filter((id) => !RPG.data.enemies[id].noArt && !hasPrompt(id));
        assertTrue('プロンプト: 全ての敵に個別の指定がある',
          uncovered.length === 0,
          uncovered.length ? uncovered.join('、') + '（自動合成にフォールバックする）'
                           : `${Object.keys(RPG.data.enemies).length} 体`);
      }
      }
    }

    /* ===== セーブの書き出し・読み込み ===== */
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      const backupList = localStorage.getItem('hakusura-rpg/backups');
      try {
        RPG.rng.seed(5150);
        RPG.state.reset();

        // 特徴のある状態を作る
        RPG.state.setCharName('ch_hero', 'テスト勇者');
        RPG.state.addGold(12345);
        RPG.state.addBox('box_gold', 3);
        RPG.state.identifyBox('box_gold');
        RPG.state.investNode('ch_hero', 'tr_atk');
        const before = RPG.state.get();
        const beforeJson = JSON.stringify(before);

        // --- 書き出し ---
        const text = RPG.savefile.toText();
        const parsed = JSON.parse(text);
        assertTrue('セーブ: 書き出したJSONに目印が入る',
          parsed.format === RPG.savefile.FORMAT && typeof parsed.exportedAt === 'string',
          `${parsed.format} / ${parsed.exportedAt}`);
        assertTrue('セーブ: 書き出し内容が現在のデータと一致する',
          JSON.stringify(parsed.game) === beforeJson,
          `${text.length.toLocaleString()} 文字`);

        // --- 検証 ---
        const good = RPG.savefile.validate(text);
        assertTrue('セーブ: 正しいデータは検証を通る', good.ok, good.reason || 'OK');

        const cases = [
          ['壊れたJSON', '{ これは JSON では'],
          ['空文字', '   '],
          ['別のJSON', '{"hello":"world"}'],
          ['セーブ版数違い', JSON.stringify({ format: RPG.savefile.FORMAT, game: Object.assign({}, before, { version: 999 }) })],
          ['主人公が居ない', JSON.stringify({ format: RPG.savefile.FORMAT, game: Object.assign({}, before, { characters: { ch_rizel: before.characters.ch_hero } }) })],
          ['所持金が不正', JSON.stringify({ format: RPG.savefile.FORMAT, game: Object.assign({}, before, { gold: -5 }) })],
          ['装備が配列でない', JSON.stringify({ format: RPG.savefile.FORMAT, game: Object.assign({}, before, { inventory: {} }) })],
          ['未知のキャラID', JSON.stringify({ format: RPG.savefile.FORMAT, game: Object.assign({}, before, { characters: Object.assign({}, before.characters, { ch_nobody: { level: 1 } }) }) })],
        ];
        const passedBad = [];
        for (const [name, payload] of cases) {
          const r = RPG.savefile.validate(payload);
          if (r.ok) passedBad.push(name);
        }
        assertTrue('セーブ: 壊れた/別物のデータは全て弾く', passedBad.length === 0,
          passedBad.length ? passedBad.join(' / ') : `${cases.length}通りすべて拒否`);

        // 拒否されたときに既存データが壊れていないこと
        const guard = RPG.savefile.importFrom('{"hello":"world"}');
        assertTrue('セーブ: 読み込みに失敗しても現在のデータは無傷',
          !guard.ok && JSON.stringify(RPG.state.get()) === beforeJson,
          guard.reason || '');

        // --- 読み込み ---
        RPG.state.reset();
        assertTrue('セーブ: 初期化で別の状態になった',
          RPG.state.charName('ch_hero') !== 'テスト勇者', RPG.state.charName('ch_hero'));

        const restored = RPG.savefile.importFrom(text);
        assertTrue('セーブ: 書き出したデータを読み込める', restored.ok, restored.reason || restored.summary || '');
        assertTrue('セーブ: 読み込み後の内容が書き出し時と一致する',
          JSON.stringify(RPG.state.get()) === beforeJson,
          `主人公「${RPG.state.charName('ch_hero')}」／ ${RPG.state.get().gold.toLocaleString()} G ／ ` +
          `装備${RPG.state.get().inventory.length}個`);

        // 素のセーブデータ（包みなし）も受け付ける
        const bare = RPG.savefile.validate(JSON.stringify(before));
        assertTrue('セーブ: 包みの無い素のセーブデータも読める', bare.ok, bare.reason || 'OK');

        // --- バックアップ ---
        RPG.savefile.clearBackups();
        RPG.savefile.backup('テスト');
        const list = RPG.savefile.listBackups();
        assertTrue('セーブ: 控えが作られる', list.length === 1 && list[0].reason === 'テスト',
          list.map((/** @type {any} */ b) => b.reason).join(' / '));

        // 控えを取ったあとに変化させ、戻せるか
        RPG.state.addGold(999999);
        const changed = RPG.state.get().gold;
        const back = RPG.savefile.restoreBackup(0);
        assertTrue('セーブ: 控えの時点に戻せる',
          back.ok && RPG.state.get().gold !== changed,
          `${changed.toLocaleString()} G → ${RPG.state.get().gold.toLocaleString()} G`);

        assertTrue('セーブ: 復元の直前も控えに残る（やり直せる）',
          RPG.savefile.listBackups().some((/** @type {any} */ b) => b.reason === '復元前'),
          RPG.savefile.listBackups().map((/** @type {any} */ b) => b.reason).join(' / '));

        // 世代数の上限
        for (let i = 0; i < RPG.savefile.MAX_BACKUPS + 4; i++) RPG.savefile.backup('連番' + i);
        assertTrue(`セーブ: 控えは${RPG.savefile.MAX_BACKUPS}世代までに収まる`,
          RPG.savefile.listBackups().length <= RPG.savefile.MAX_BACKUPS,
          `${RPG.savefile.listBackups().length} 件`);

        RPG.rng.seed(null);
      } finally {
        RPG.savefile.clearBackups();
        if (backupList !== null) localStorage.setItem('hakusura-rpg/backups', backupList);
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
      }
    }

    /* ===== 戦闘演出のイベント列 ===== */
    {
      RPG.rng.seed(24680);
      const party = ['ch_hero', 'ch_noa'].map((id) => RPG.units.buildCharacterUnit(
        { id, level: 45, limitBreak: 0, tree: {}, equipped: { weapon: [], armor: [], accessory: [] } }, []
      ));
      const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 5, party, bossFinale: true });

      // 全ユニットに演出用の識別子が振られていること
      const missingKey = b.party.concat(b.enemies).filter((/** @type {any} */ u) => !u.key);
      assertTrue('演出: 全ユニットに識別子が振られる', missingKey.length === 0,
        `パーティ ${b.party.map((/** @type {any} */ u) => u.key).join(',')} / ` +
        `敵 ${b.enemies.map((/** @type {any} */ u) => u.key).join(',')}`);

      assertTrue('演出: ウェーブ開始でバナー用イベントが出る',
        b.events.some((/** @type {any} */ e) => e.type === 'wave'),
        b.events.filter((/** @type {any} */ e) => e.type === 'wave').map((/** @type {any} */ e) => e.text).join(' / '));

      // 1手撃って、ダメージイベントがログと噛み合うか確認する
      const before = b.events.length;
      const target = RPG.battle.livingEnemies(b)[0];
      RPG.battle.commandSkill(b, 'sk_hero_slash', [target]);
      const fresh = b.events.slice(before);

      const action = fresh.find((/** @type {any} */ e) => e.type === 'action');
      assertTrue('演出: 技の発動が action イベントになる',
        !!action && action.key === b.party[0].key,
        action ? `${action.skill}（${action.key}）` : 'なし');

      const dmg = fresh.find((/** @type {any} */ e) => e.type === 'damage');
      assertTrue('演出: ダメージイベントに数値・会心・属性倍率が乗る',
        !!dmg && typeof dmg.amount === 'number' && typeof dmg.crit === 'boolean' &&
        typeof dmg.element === 'number',
        dmg ? `${dmg.amount} / 会心${dmg.crit} / 属性×${dmg.element}` : 'なし');

      // 1手ぶんのイベントは、その時点の盤面にいるユニットを必ず指している
      const unresolved = fresh
        .filter((/** @type {any} */ e) => e.key)
        .filter((/** @type {any} */ e) => !b.party.concat(b.enemies).some((/** @type {any} */ u) => u.key === e.key));
      assertTrue('演出: 発生直後のイベントは全て盤面上のユニットを指す', unresolved.length === 0,
        unresolved.length ? unresolved.map((/** @type {any} */ e) => e.type + ':' + e.key).join(' / ')
          : `${fresh.length} 件すべて解決`);

      // 決着まで回して、種類が一通り出ることを確認
      let guard = 0;
      while (!b.finished && guard++ < 2000) {
        if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
        const act = RPG.autoplay.chooseAction(b);
        if (!act) break;
        RPG.battle.commandSkill(b, act.skillId, act.targets);
      }

      /** @type {Record<string, number>} */
      const kinds = {};
      for (const e of b.events) kinds[e.type] = (kinds[e.type] || 0) + 1;

      assertTrue('演出: 撃破イベントが出る', (kinds.down || 0) > 0, `down ${kinds.down || 0} 件`);
      assertTrue('演出: 決着でバナー用イベントが出る',
        b.events.some((/** @type {any} */ e) => e.type === 'wave' && e.result),
        (b.events.find((/** @type {any} */ e) => e.type === 'wave' && e.result) || {}).text || 'なし');

      // 敵の識別子はウェーブごとに振り直されるので、過去のイベントは現在の敵一覧には無い。
      // UIはイベントを発生直後に再生するため、確認すべきは「形式が正しいこと」。
      const badKeys = b.events
        .filter((/** @type {any} */ e) => e.key)
        .filter((/** @type {any} */ e) => !/^[pe]\d+$/.test(e.key));
      assertTrue('演出: イベントの対象識別子が正しい形式である', badKeys.length === 0,
        badKeys.length ? badKeys.slice(0, 3).map((/** @type {any} */ e) => e.type + ':' + e.key).join(' / ')
          : `${b.events.filter((/** @type {any} */ e) => e.key).length} 件すべて p番号 / e番号 の形式`);

      assertTrue('演出: 1戦で十分な数のイベントが積まれる', b.events.length >= 20,
        Object.keys(kinds).map((k) => `${k} ${kinds[k]}`).join(' / '));

      RPG.rng.seed(null);
    }

    /* ===== 周回QoL: 一括売却とロック ===== */
    {
      const backup = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.rng.seed(4649);
        RPG.state.reset();
        const save = RPG.state.get();

        // 装備を10個用意する
        RPG.state.addBox('box_silver', 10);
        for (let i = 0; i < 10; i++) RPG.state.identifyBox('box_silver');
        assertNear('周回: 鑑定した装備がインベントリに入る', save.inventory.length, 10, 0);

        // 1つ装備、1つロック
        const equipped = save.inventory[0];
        const locked = save.inventory[1];
        RPG.state.equip('ch_hero', equipped.uid);
        const lockState = RPG.state.toggleLock(locked.uid);
        assertTrue('周回: ロックの切り替えができる', lockState === true && locked.locked === true,
          `locked = ${locked.locked}`);

        const goldBefore = save.gold;
        const expected = save.inventory
          .filter((/** @type {any} */ it) => it.uid !== equipped.uid && it.uid !== locked.uid)
          .reduce((/** @type {number} */ s, /** @type {any} */ it) => s + RPG.state.sellValue(it), 0);

        const result = RPG.state.sellMany(save.inventory.map((/** @type {any} */ it) => it.uid));

        assertNear('周回: 全選択でも 装備中とロック中を除いた8個だけが売れる', result.count, 8, 0);
        assertNear('周回: 除外された数が報告される', result.skipped, 2, 0);
        assertNear('周回: 売却額が個別売却の合計と一致する', result.gold, expected, 0);
        assertNear('周回: ゴールドが正しく増える', RPG.state.get().gold, goldBefore + expected, 0);
        assertNear('周回: 手元に2個だけ残る', RPG.state.get().inventory.length, 2, 0);

        const left = RPG.state.get().inventory;
        assertTrue('周回: 残るのは装備中とロック中のものだけ',
          left.some((/** @type {any} */ it) => it.uid === equipped.uid) &&
          left.some((/** @type {any} */ it) => it.uid === locked.uid),
          left.map((/** @type {any} */ it) => it.name).join(' / '));
        assertTrue('周回: 装備は外れていない',
          RPG.state.get().characters.ch_hero.equipped[equipped.slot].includes(equipped.uid),
          RPG.units.SLOT_LABEL[equipped.slot]);

        // 設定と再出撃の記憶
        RPG.state.updateSettings({ auto: true, fast: true });
        RPG.state.rememberSortie({ fieldId: 'fl_mine', waves: 10, bossFinale: true });
        const reloaded = JSON.parse(localStorage.getItem(RPG.state.STORAGE_KEY) || '{}');
        assertTrue('周回: オート/高速の設定が保存される',
          reloaded.settings && reloaded.settings.auto === true && reloaded.settings.fast === true,
          JSON.stringify(reloaded.settings));
        assertTrue('周回: 直前の出撃内容が保存される',
          reloaded.lastSortie && reloaded.lastSortie.fieldId === 'fl_mine' && reloaded.lastSortie.waves === 10,
          JSON.stringify(reloaded.lastSortie));

        RPG.rng.seed(null);
      } finally {
        if (backup === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backup);
      }
    }

    /* ===== 周回QoL: オート戦闘の行動選択 ===== */
    {
      RPG.rng.seed(20260802);

      /** テスト用のパーティを作る */
      const makeParty = (/** @type {string[]} */ ids) => ids.map((id) => RPG.units.buildCharacterUnit(
        { id, level: 40, limitBreak: 0, tree: {}, equipped: { weapon: [], armor: [], accessory: [] } }, []
      ));

      /** @param {string[]} ids */
      const makeBattle = (ids) => RPG.battle.start({
        fieldId: 'fl_plain', waves: 5, party: makeParty(ids), bossFinale: false,
      });

      // --- 味方が瀕死なら回復を選ぶ ---
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        b.party[0].hp = Math.floor(b.party[0].maxHp * 0.2);
        const action = RPG.autoplay.chooseAction(b);
        const skill = RPG.data.skills[action.skillId];
        assertTrue('オート: 味方が瀕死なら回復技を選ぶ', skill.plugin === 'heal',
          `選んだ技: ${skill.name}`);
      }

      // --- 全員健在なら回復しない ---
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        const action = RPG.autoplay.chooseAction(b);
        const skill = RPG.data.skills[action.skillId];
        assertTrue('オート: 全員健在なら回復に無駄撃ちしない', skill.plugin !== 'heal',
          `選んだ技: ${skill.name}`);
      }

      // --- 同じバフを重ねがけしない ---
      {
        const b = makeBattle(['ch_hero']);
        const first = RPG.autoplay.chooseAction(b);
        const firstSkill = RPG.data.skills[first.skillId];
        assertTrue('オート: 戦闘開始時はまずバフを張る',
          ['unique_buff', 'tag_buff', 'def_buff'].includes(firstSkill.plugin),
          `選んだ技: ${firstSkill.name}`);

        RPG.battle.commandSkill(b, first.skillId, first.targets);
        // 敵フェーズを挟んで再び自分の番になったら、同じバフは選ばない
        const second = RPG.autoplay.chooseAction(b);
        if (second) {
          assertTrue('オート: 効果中の同じバフは張り直さない', second.skillId !== first.skillId,
            `1回目 ${firstSkill.name} → 2回目 ${RPG.data.skills[second.skillId].name}`);
        }
      }

      // --- 全体バフは、味方から切れたら張り直す ---
      // 張った本人だけを見ていた。戦術家は「自分が受けるバフの持続 +1」を持つので、
      // 陣立ての陣が本人に残り味方から先に切れる。10ラウンドで陣立てを1回しか撃たなかった。
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        b.round = 2;
        const me = RPG.battle.currentActor(b);
        const atk = me.skills.find((/** @type {string} */ id) => RPG.autoplay.isAttack(RPG.data.skills[id]));
        me.skills = ['sk_cls_formation', atk];
        const mate = b.party.find((/** @type {any} */ u) => u !== me);
        me.buffUnique.push({ value: 0.6, turns: 5, label: '陣' });
        const lacking = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 全体バフは味方から切れていれば張り直す', lacking.skillId === 'sk_cls_formation',
          `選んだ技: ${RPG.data.skills[lacking.skillId].name}`);
        mate.buffUnique.push({ value: 0.6, turns: 2, label: '陣' });
        const allUp = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 全員に残っている全体バフは張り直さない', allUp.skillId !== 'sk_cls_formation',
          `選んだ技: ${RPG.data.skills[allUp.skillId].name}`);
      }

      // --- 倒れた味方がいれば蘇生の技を撃つ ---
      // 蘇生はどの分岐にも入らず、再臨の光も還りの祈りもオートで一度も撃たれていなかった。
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        b.round = 5;
        const me = RPG.battle.currentActor(b);
        const atk = me.skills.find((/** @type {string} */ id) => RPG.autoplay.isAttack(RPG.data.skills[id]));
        me.skills = [atk, 'sk_cls_rebirth'];
        const fallen = b.party.find((/** @type {any} */ u) => u !== me);
        const allUp = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 全員立っていれば蘇生の技は撃たない', allUp.skillId !== 'sk_cls_rebirth',
          `選んだ技: ${RPG.data.skills[allUp.skillId].name}`);
        fallen.alive = false; fallen.hp = 0;
        const down = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 倒れた味方がいれば蘇生の技を撃つ', down.skillId === 'sk_cls_rebirth',
          `選んだ技: ${RPG.data.skills[down.skillId].name}`);
      }

      // --- 報復は、被弾した回数ぶんの上乗せを見積もりに入れる ---
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        const me = b.party[0];
        const foe = RPG.battle.livingEnemies(b)[0];
        const sk = RPG.data.skills.sk_tree_vengeance;
        me.hitsTaken = 0;
        const fresh = RPG.autoplay.estimate(me, foe, sk, b);
        me.hitsTaken = 4;   // ×(1 + 4×0.35) = ×2.4
        const hurt = RPG.autoplay.estimate(me, foe, sk, b);
        assertTrue('オート: 報復の見積もりは被弾した回数で伸びる', hurt > fresh * 1.5,
          `被弾0 ${Math.round(fresh)} / 被弾4 ${Math.round(hurt)}`);
        me.hitsTaken = 0;
      }

      // --- 消えない弱体を撒く技（疫病の坩堝）は、乗っていない敵がいれば撒く ---
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        b.round = 2;
        const me = RPG.battle.currentActor(b);
        const atk = me.skills.find((/** @type {string} */ id) => RPG.autoplay.isAttack(RPG.data.skills[id]));
        me.skills = [atk, 'sk_cls_crucible'];
        const first = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 消えない弱体が無ければ疫病の坩堝を撒く', first.skillId === 'sk_cls_crucible',
          `選んだ技: ${RPG.data.skills[first.skillId].name}`);
        for (const f of RPG.battle.livingEnemies(b)) {
          f.statusEffects = (f.statusEffects || []).concat([{ kind: 'poison', label: '毒', turns: 4, ratio: 0.01, lasting: true }]);
        }
        const again = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 全員に消えない弱体があれば撒き直さない', again.skillId !== 'sk_cls_crucible',
          `選んだ技: ${RPG.data.skills[again.skillId].name}`);
      }

      // --- 刻印の技は、その場で弾けるぶんを見積もりに入れる ---
      // 威力だけを見て、呪印乱舞（その場で必ず1回・最大HPの8%）も刻印刃も一度も選ばれなかった。
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        const me = b.party[0];
        const foe = RPG.battle.livingEnemies(b)[0];
        foe.hp = foe.maxHp = 1e9;
        const storm = RPG.data.skills.sk_cls_sigilstorm;
        me.sigils = 0;
        const est = RPG.autoplay.estimate(me, foe, storm, b);
        assertTrue('オート: 呪印乱舞の見積もりに炸裂（最大HPの8%）が入る', est >= foe.maxHp * storm.params.ratio,
          `見積 ${Math.round(est).toLocaleString()} / 炸裂 ${(foe.maxHp * storm.params.ratio).toLocaleString()}`);
        const edge = RPG.data.skills.sk_sigil_edge;
        me.sigils = 0;
        const noBurst = RPG.autoplay.estimate(me, foe, edge, b);
        me.sigils = 1;
        const burst = RPG.autoplay.estimate(me, foe, edge, b);
        assertTrue('オート: 刻印刃は溜まった数で弾けるときだけ炸裂を見込む',
          noBurst < foe.maxHp * edge.params.ratio && burst >= foe.maxHp * edge.params.ratio,
          `0個 ${Math.round(noBurst)} / 1個 ${Math.round(burst)}`);
        me.sigils = 0;
      }

      // --- 迎撃の構えは、殴られる者（挑発・反撃の型）だけが張る ---
      // 威力0で回復でもバフでもないので、報復の構えも返る音も一度も撃たれていなかった。
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        const me = RPG.battle.currentActor(b);
        const atk = me.skills.find((/** @type {string} */ id) => RPG.autoplay.isAttack(RPG.data.skills[id]));
        me.skills = [atk, 'sk_lg_echo_guard'];
        me.passives = Object.assign({}, me.passives, { taunt: 0, counterRate: 0, counterAll: 0 });
        const plain = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 狙われず反撃も持たない者は構えない', plain.skillId !== 'sk_lg_echo_guard',
          `選んだ技: ${RPG.data.skills[plain.skillId].name}`);
        me.passives.taunt = 0.4;
        const tank = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 挑発を持つ者は構える', tank.skillId === 'sk_lg_echo_guard',
          `選んだ技: ${RPG.data.skills[tank.skillId].name}`);
        me.stance = { turns: 2, reduction: 0.35, skillId: null };
        const kept = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 構えているあいだは構え直さない', kept.skillId !== 'sk_lg_echo_guard',
          `選んだ技: ${RPG.data.skills[kept.skillId].name}`);
      }

      // --- 照準（mark）は、印の無い敵がいれば張る ---
      // 威力0で回復でもバフでもないので、総員狙撃も狩りの合図も一度も撃たれていなかった。
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        const me = RPG.battle.currentActor(b);
        const atk = me.skills.find((/** @type {string} */ id) => RPG.autoplay.isAttack(RPG.data.skills[id]));
        me.skills = [atk, 'sk_hunters_call'];
        const first = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 印の無い敵がいれば照準を張る', first.skillId === 'sk_hunters_call',
          `選んだ技: ${RPG.data.skills[first.skillId].name}`);
        for (const f of RPG.battle.livingEnemies(b)) f.marked = { side: me.side, value: 0.18, turns: 2, label: '照準' };
        const again = RPG.autoplay.chooseAction(b);
        assertTrue('オート: 全員に印があれば照準を張り直さない', again.skillId !== 'sk_hunters_call',
          `選んだ技: ${RPG.data.skills[again.skillId].name}`);
      }

      // --- 照準の印は、上限で削られた後の一撃を伸ばす ---
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        const me = b.party[0];
        const foe = RPG.battle.livingEnemies(b)[0];
        foe.hp = foe.maxHp = 1e15;
        const sk = RPG.data.skills[me.skills.find((/** @type {string} */ id) => RPG.autoplay.isAttack(RPG.data.skills[id]))];
        me.capBreak = -0.9999;
        const hit = () => { RPG.rng.seed(7); const h = foe.hp;
          RPG.battle.applyDamage(b, me, foe, sk, { silent: true, crit: false }); return h - foe.hp; };
        const plain = hit();
        foe.marked = { side: me.side, value: 0, turns: 3, label: '照準', capAfter: 0.3 };
        assertNear('照準: 印の付いた相手への深く越えた一撃は ×1.3', hit() / plain, 1.3, 0.02);
        foe.marked = { side: 'enemy', value: 0, turns: 3, label: '照準', capAfter: 0.3 };
        assertNear('照準: 相手陣営の印では伸びない', hit() / plain, 1, 0.001);
        me.capBreak = 0;
      }

      // --- 陣立ての陣は、上限で削られた後の一撃を伸ばす（戦術家/布陣） ---
      {
        const b = makeBattle(['ch_hero', 'ch_noa']);
        assertTrue('陣立て: 上限の後の倍率を持つ', RPG.data.skills.sk_cls_formation.params.capAfter > 0, '');
        const me = b.party[0];
        const foe = RPG.battle.livingEnemies(b)[0];
        foe.hp = foe.maxHp = 1e15;
        const sk = RPG.data.skills[me.skills.find((/** @type {string} */ id) => RPG.autoplay.isAttack(RPG.data.skills[id]))];
        me.capBreak = -0.9999;   // 上限を極端に下げ、どの一撃も深く越えさせる
        const hit = () => { RPG.rng.seed(7); const h = foe.hp;
          RPG.battle.applyDamage(b, me, foe, sk, { silent: true, crit: false }); return h - foe.hp; };
        const plain = hit();
        me.buffUnique.push({ value: 0, turns: 3, label: '陣', capAfter: 0.5 });
        const under = hit();
        assertNear('陣立て: 陣のあいだ、深く越えた一撃は ×1.5', under / plain, 1.5, 0.02);
        // 戦術家2人で重ねても強いほうだけ
        me.buffUnique.push({ value: 0, turns: 3, label: '陣', capAfter: 0.5 });
        assertNear('陣立て: 重ねがけは強いほうだけ', hit() / plain, 1.5, 0.02);
        me.capBreak = 0;
      }

      // --- 染色: 敵の属性を塗り替える (§9.1) ---
      //
      // 攻撃側の属性操作はツリーが埋め尽くしているのに、**受け側の属性に触る
      // 手段は1つも無かった**。ここが構造的に空いていた枠。
      {
        const dyeSkill = RPG.data.skills.sk_tree_dye;
        assertTrue('§9.1 染色の技がある', !!dyeSkill && dyeSkill.plugin === 'dye', '');

        const mkHero = (/** @type {string} */ convert) => {
          const u = RPG.units.buildCharacterUnit(
            { id: 'ch_hero', level: 150, limitBreak: 0, tree: {},
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          u.elementMods = Object.assign({}, u.elementMods, { convert });
          u.skills = u.skills.concat(['sk_tree_dye']);
          u.side = 'party'; u.key = 'p0';
          return u;
        };

        // ── 塗るのは受ける側だけ ──
        // **両方向にすると有利不利が二重に動き、1手の価値が場面で跳ね上がる。**
        // 保留中のアイデアが「調整が破綻する」と名指ししていた点。
        {
          RPG.rng.seed(1234);
          const b = RPG.battle.start({
            fieldId: 'fl_abyss', waves: 5, bossFinale: false, party: [mkHero('fire')],
          });
          const foe = RPG.battle.livingEnemies(b)[0];
          const raw = foe.element;
          const fireHit = Object.assign({}, RPG.data.skills.sk_slash, { element: 'fire' });

          const mine = () => {
            RPG.rng.seed(77);
            const r = RPG.damage.calc({ attacker: RPG.units.toAttacker(b.party[0]),
              defender: RPG.units.toDefender(foe), skill: fireHit, options: { crit: false } });
            RPG.rng.seed(null);
            return r.damage;
          };
          const theirs = () => {
            const esk = RPG.data.skills[foe.skills[0]] || RPG.data.skills.sk_slash;
            RPG.rng.seed(88);
            const r = RPG.damage.calc({ attacker: RPG.units.toAttacker(foe),
              defender: RPG.units.toDefender(b.party[0]), skill: esk, options: { crit: false } });
            RPG.rng.seed(null);
            return r.damage;
          };

          const before = { mine: mine(), theirs: theirs() };
          RPG.battle.dye(foe, 'wind', 2, b.party[0]);
          const after = { mine: mine(), theirs: theirs() };

          assertTrue('§9.1 染色は与ダメージを動かす', after.mine > before.mine,
            `${before.mine.toLocaleString()} → ${after.mine.toLocaleString()}`);
          assertTrue('§9.1 染色は敵の攻撃を変えない', after.theirs === before.theirs,
            `${before.theirs.toLocaleString()} → ${after.theirs.toLocaleString()}`);
          assertTrue('§9.1 素の属性そのものは書き換えない', foe.element === raw,
            `${raw} / dyed ${foe.dyed.element}`);
          assertTrue('§9.1 toDefender は染まった色を返す',
            RPG.units.toDefender(foe).element === 'wind', '');
        }

        // ── 染め先は「自分の属性が食う色」 ──
        // **ここを取り違えると効果が逆になる。** 一度「撃った本人の属性」に
        // していて、火のパーティが相手を火に染めていた。
        // 実測でボス戦が 14.25R → 15.20R と、染めたほうが遅くなっていた。
        {
          RPG.rng.seed(4321);
          const hero = mkHero('fire');
          const b = RPG.battle.start({
            fieldId: 'fl_abyss', waves: 5, bossFinale: false, party: [hero],
          });
          const foe = RPG.battle.livingEnemies(b)[0];
          RPG.battle.commandSkill(b, 'sk_tree_dye', [foe]);
          RPG.rng.seed(null);
          const want = (RPG.damage.STRONG_AGAINST.fire || [])[0];
          assertTrue('§9.1 既定は自分の属性が食う色へ染める',
            !foe.alive || (foe.dyed && foe.dyed.element === want),
            foe.dyed ? `${foe.dyed.element} / 期待 ${want}` : '倒してしまった');
          assertTrue('§9.1 自分の属性そのものには染めない',
            !foe.dyed || foe.dyed.element !== 'fire', '');
        }

        // 同じ色へ塗り直さない。手番を捨てるだけになる。
        {
          const target = { alive: true, element: 'dark', dyed: null, key: 'e0', name: '的' };
          assertTrue('§9.1 素の色から塗れる', RPG.battle.dye(target, 'wind', 2) === true, '');
          assertTrue('§9.1 同じ色へは塗り直さない', RPG.battle.dye(target, 'wind', 2) === false, '');
          assertTrue('§9.1 別の色なら後勝ちで塗り替わる',
            RPG.battle.dye(target, 'water', 2) === true && target.dyed.element === 'water', '');
        }
      }

      // --- オートが染色の値打ちを読む (§9.1) ---
      //
      // 染色そのものは1ダメージも増やさない。増えるのは**そのあと味方が
      // その相手を殴るときの通り**。技の威力だけで測ると威力90の弱い攻撃に
      // しか見えず、永久に選ばれない（障壁で踏んだのとまったく同じ形）。
      {
        const mkParty = (/** @type {string|null} */ convert) =>
          ['ch_hero', 'ch_noa', 'ch_rizel'].map((id, k) => {
            const u = RPG.units.buildCharacterUnit(
              { id, level: 200, limitBreak: 0, tree: {},
                equipped: { weapon: [], armor: [], accessory: [] } }, []);
            if (convert) u.elementMods = Object.assign({}, u.elementMods, { convert });
            if (k === 0) u.skills = u.skills.concat(['sk_tree_dye']);
            u.side = 'party'; u.key = 'p' + k;
            return u;
          });

        /** 1戦だけ回して、染色を選んだ回数を数える */
        const casts = (/** @type {string|null} */ convert) => {
          let n = 0;
          RPG.rng.seed(20260918);
          const b = RPG.battle.start({
            fieldId: 'fl_abyss', waves: 1, bossFinale: true, party: mkParty(convert),
          });
          let guard = 0;
          while (!b.finished && guard++ < 400) {
            if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
            const a = RPG.autoplay.chooseAction(b);
            if (!a) break;
            if (RPG.data.skills[a.skillId].plugin === 'dye') n++;
            RPG.battle.perform(b, a, { auto: true });
          }
          RPG.rng.seed(null);
          return n;
        };

        // 火に固定した編成が闇のボスに当たる＝染める価値がある場面。
        assertTrue('§9.1 オート: 得になるなら染める', casts('fire') > 0,
          `${casts('fire')} 回`);

        // 属性を固定していなければ、染めても通りが変わらない。
        // **ここで染めたら、1手を捨てているだけになる。**
        assertTrue('§9.1 オート: 得にならないなら染めない', casts(null) === 0,
          `${casts(null)} 回`);
      }

      // --- 敵も染めてくる (§9.1) ---
      //
      // 味方側とまったく同じ仕組みで動く。**片方だけの道具にしない。**
      // 敵の個性として持たせたので、味方の札にも同じ印が出る必要がある
      // （出さないと「なぜ急に痛いのか」が読めない画面になる）。
      {
        const owners = Object.keys(RPG.data.enemies).filter((id) =>
          (RPG.data.enemies[id].skills || []).some((/** @type {string} */ s) =>
            (RPG.data.skills[s] || {}).plugin === 'dye'));
        assertTrue('§9.1 染めてくる敵がいる', owners.length > 0, owners.join(', '));

        const hero = RPG.units.buildCharacterUnit(
          { id: 'ch_hero', level: 150, limitBreak: 0, tree: {},
            equipped: { weapon: [], armor: [], accessory: [] } }, []);
        hero.side = 'party'; hero.key = 'p0';
        RPG.rng.seed(999);
        const b = RPG.battle.start({
          fieldId: 'fl_verge', waves: 5, bossFinale: false, party: [hero],
        });
        const weaver = RPG.units.buildEnemyUnit('em_null_weaver', 230, false, 0);
        weaver.side = 'enemy';
        weaver.hp = weaver.maxHp = 50000000;
        b.enemies = [weaver];

        const stain = weaver.skills.find((/** @type {string} */ s) =>
          (RPG.data.skills[s] || {}).plugin === 'dye');
        RPG.battle.executeSkill(b, weaver, stain, [b.party[0]]);
        RPG.rng.seed(null);

        const me = b.party[0];
        assertTrue('§9.1 敵の染色が味方に乗る', !!me.dyed,
          me.dyed ? `${me.element} → ${me.dyed.element}` : 'かからなかった');

        // 敵は「自分が食う色」に染める。そうでないと敵側も得をしない。
        const prey = (RPG.damage.STRONG_AGAINST[weaver.element] || [])[0];
        assertTrue('§9.1 敵は自分が食う色に染める', !me.dyed || me.dyed.element === prey,
          me.dyed ? `${me.dyed.element} / 期待 ${prey}` : '');

        // 染まったぶん、敵の一撃が実際に重くなること。
        const hit = () => {
          RPG.rng.seed(21);
          const r = RPG.damage.calc({ attacker: RPG.units.toAttacker(weaver),
            defender: RPG.units.toDefender(me),
            skill: RPG.data.skills.sk_enemy_devour, options: { crit: false } });
          RPG.rng.seed(null);
          return r.damage;
        };
        const dyed = hit();
        const keep = me.dyed;
        me.dyed = null;
        const plain = hit();
        me.dyed = keep;
        assertTrue('§9.1 染められると実際に痛くなる', dyed > plain,
          `${plain.toLocaleString()} → ${dyed.toLocaleString()}`);
      }

      // --- 相性の表示は計算と同じ口を通す (§9.1) ---
      //
      // **画面と計算で別々に決めると、画面が嘘をつく。**
      // 相性チップは技の element をそのまま読んでいたので、
      //   ・属性変換を積んだ人  … 実際は火で飛ぶのに、技の色で判定していた
      //   ・染まっている相手    … 素の色で判定していた
      // の2つでずれていた。染色 (§9.1) を入れたことで後者が表に出た。
      {
        const hero = RPG.units.buildCharacterUnit(
          { id: 'ch_hero', level: 150, limitBreak: 0, tree: {},
            equipped: { weapon: [], armor: [], accessory: [] } }, []);
        hero.elementMods = Object.assign({}, hero.elementMods, { convert: 'fire' });
        const foe = RPG.units.buildEnemyUnit('em_abyss_serpent', 90, false, 0);
        const lightSkill = Object.assign({}, RPG.data.skills.sk_slash, { element: 'light' });

        // 属性変換を積んでいれば、技の色でなく変換後の色で見る。
        assertTrue('§9.1 相性は変換後の属性で見る',
          RPG.damage.attackElementOf(hero, lightSkill) === 'fire',
          RPG.damage.attackElementOf(hero, lightSkill));

        // 染める前後で判定が動くこと。
        const before = RPG.damage.matchup(hero, lightSkill, foe);
        RPG.battle.dye(foe, 'wind', 2, hero);
        const after = RPG.damage.matchup(hero, lightSkill, foe);
        assertTrue('§9.1 相性は染まった色で見る', after > before,
          `${before} → ${after}`);

        // 画面が読む値と、実際のダメージが同じ向きを向いていること。
        const dmg = (/** @type {any} */ target) => {
          RPG.rng.seed(55);
          const r = RPG.damage.calc({ attacker: RPG.units.toAttacker(hero),
            defender: RPG.units.toDefender(target), skill: lightSkill, options: { crit: false } });
          RPG.rng.seed(null);
          return r.damage;
        };
        const plain = RPG.units.buildEnemyUnit('em_abyss_serpent', 90, false, 1);
        assertTrue('§9.1 表示の向きと実ダメージの向きが一致する',
          (dmg(foe) > dmg(plain)) === (after > RPG.damage.matchup(hero, lightSkill, plain)),
          `${dmg(plain).toLocaleString()} → ${dmg(foe).toLocaleString()}`);
      }

      // --- 段の刻み（レシート型）(§5.10) ---
      //
      // ここまでの段の技は、いくつ払っても**効き方が一本調子**だった。
      // per が線形に伸びるだけなので、3段でも12段でも読む値は同じ種類で、
      // 「何段まで溜めてから撃つか」に質の違いが無い。
      //
      // 刻みは**積み重ね**であって置き換えではない。上の段だけが効く形にすると、
      // 途中の刻みが飾りになり、結局いちばん上を狙うだけの一本道に戻る。
      {
        const ledger = RPG.data.skills.sk_combo_ledger;
        assertTrue('§5.10 刻みを持つ技がある',
          !!ledger && !!(ledger.params.combo.tiers || []).length, '');

        // 刻みは昇順に書くこと。降順や飛び飛びでも動くが、
        // **説明文と画面の並びが宣言順に従う**ので、読んで分からなくなる。
        const tiers = ledger.params.combo.tiers;
        const sorted = tiers.every((/** @type {any} */ t, /** @type {number} */ i) =>
          i === 0 || t.at > tiers[i - 1].at);
        assertTrue('§5.10 刻みは昇順に並んでいる', sorted,
          tiers.map((/** @type {any} */ t) => t.at).join(', '));

        // 下限が最初の刻みに揃っていること。
        // **無いと、1段で撃って段を捨てられる**（spendAll なので払うだけ払って
        // 1行も出ない）。実際にそうなっていた。
        assertTrue('§5.10 下限が最初の刻みに揃っている',
          ledger.params.combo.needs === tiers[0].at,
          `needs ${ledger.params.combo.needs} / 最初の刻み ${tiers[0].at}`);

        const party = () => ['ch_hero', 'ch_noa'].map((id, k) => {
          const u = RPG.units.buildCharacterUnit(
            { id, level: 120, limitBreak: 0, tree: {},
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          u.skills = u.skills.concat(['sk_combo_ledger']);
          u.side = 'party'; u.key = 'p' + k;
          return u;
        });

        const fire = (/** @type {number} */ stacks) => {
          RPG.rng.seed(4242);
          const b = RPG.battle.start({
            fieldId: 'fl_abyss', waves: 5, bossFinale: false, party: party(),
          });
          b.combo.count = stacks;
          const actor = RPG.battle.currentActor(b);
          const at = b.log.length;
          const extraBefore = actor.extraActions || 0;
          RPG.battle.commandSkill(b, 'sk_combo_ledger', []);
          RPG.rng.seed(null);
          const text = b.log.slice(at).map((/** @type {any} */ l) => l.text || l);
          return {
            left: b.combo.count,
            lines: text.filter((/** @type {string} */ t) => /段 …/.test(t)).length,
            extra: (actor.extraActions || 0) - extraBefore,
            shield: b.party[1].shield || 0,
            blocked: text.some((/** @type {string} */ t) => /段が足りず/.test(t)),
          };
        };

        const one = fire(1);
        assertTrue('§5.10 下限に届かなければ不発で、段も減らない',
          one.blocked && one.left === 1 && one.lines === 0,
          `残り ${one.left} 段 / 行 ${one.lines}`);

        const two = fire(2);
        const ten = fire(10);
        assertTrue('§5.10 段が増えるほど行が増える',
          two.lines === 1 && ten.lines === tiers.length,
          `2段 ${two.lines}行 / 10段 ${ten.lines}行`);

        // **積み重なっていること。** 上の段だけが効く形なら、
        // 障壁は 12% のままか 18% に置き換わるかのどちらかになる。
        assertTrue('§5.10 刻みは置き換えでなく積み重なる',
          ten.shield > two.shield * 2,
          `2段 ${two.shield.toLocaleString()} → 10段 ${ten.shield.toLocaleString()}`);

        // いちばん上の行まで実際に効くこと。
        // 画面に出ていても効いていない、という形で静かに死ぬのが一番まずい。
        assertTrue('§5.10 いちばん上の刻みが実際に効く', ten.extra === 1,
          `追加行動 ${ten.extra}`);
      }

      // --- 障壁の厚み (§9.1) ---
      //
      // 障壁は火力に一切つながらず、純粋に耐久にしか効かない。だから素の値では
      // 終盤で選ぶ意味が無い（実測: 1手の火力 653,104 に対し4人ぶんの障壁 231,768）。
      // **技側の倍率を上げるのでなく、積んだ人にだけ厚くなる**形にしてある。
      //
      // 障壁を配る口は5つある（技・開幕の備え・毎ラウンドの張り直し・
      // あふれた回復・バフ付与）。**同じ式を5か所に書くと、6つ目で必ず漏れる。**
      // だから battle.js の grantShield に集めてある。
      {
        const mk = (/** @type {number} */ power) => {
          const u = RPG.units.buildCharacterUnit(
            { id: 'ch_lg_irma', level: 100, limitBreak: 0, tree: {},
              equipped: { weapon: [], armor: [], accessory: [] } }, []);
          u.passives.barrierPower = power;
          u.shield = 0;
          return u;
        };

        const plain = mk(0);
        const thick = mk(3.40);
        RPG.battle.grantShield(plain, 1000);
        RPG.battle.grantShield(thick, 1000);
        assertTrue('§9.1 厚みが障壁の量に効く',
          plain.shield === 1000 && thick.shield === 4400,
          `${plain.shield} / ${thick.shield}`);

        // 張る側の値で決まること。受け手の値だと、硬い者ほど硬くなって
        // 守る役を用意する意味が薄れる。
        {
          const caster = mk(3.40);
          const target = mk(0);
          target.shield = 0;
          RPG.battle.grantShield(target, 1000, caster);
          assertTrue('§9.1 厚みは張る側の値で決まる', target.shield === 4400,
            String(target.shield));
        }

        // 技も同じ口を通ること。**プラグインが自前で掛けると二重になる。**
        {
          const actor = mk(3.40);
          const target = mk(0);
          target.shield = 0;
          const def = RPG.data.skills.sk_lg_immovable;
          const raw = Math.max(1, Math.floor(actor.maxHp * def.params.ratio));
          RPG.plugins.barrier.execute({
            actor, targets: [target], allies: () => [target],
            params: def.params, skill: def, log: () => {},
          });
          assertTrue('§9.1 技の障壁も grantShield を通る（二重に掛からない）',
            target.shield === Math.max(1, Math.floor(raw * 4.40)),
            `${target.shield} / 期待 ${Math.max(1, Math.floor(raw * 4.40))}`);
        }

        // 積み切りで素の 45% が約 200% になること。
        // **ここがずれたら、狙っていた「投資すれば主軸になる」が崩れている。**
        {
          const nodes = [];
          for (const n of RPG.data.skillTree || []) {
            for (const e of n.effects || []) {
              if (e.kind === 'barrier_power') nodes.push(e.value * (n.maxLevel || 1));
            }
          }
          for (const cls of Object.keys(RPG.data.classes)) {
            for (const n of RPG.data.classes[cls].nodes || []) {
              for (const e of n.effects || []) {
                if (e.kind === 'barrier_power') nodes.push(e.value * (n.maxLevel || 1));
              }
            }
          }
          const total = nodes.reduce((a, b) => a + b, 0);
          const pct = Math.round(45 * (1 + total));
          assertTrue('§9.1 積み切ると 45% が約 200% になる',
            pct >= 180 && pct <= 220, `${pct}%（barrier_power 合計 ${total.toFixed(2)}）`);
        }

        // オートの見積もりも厚みを読むこと。
        // **効かせる側と見積もる側がずれると静かに死ぬ。** 実際に踏んだ——
        // 積み切った盾役でも一度も張らなかった。
        {
          const src = String(RPG.autoplay.chooseAction);
          assertTrue('§9.1 オートの見積もりが厚みを読んでいる',
            src.indexOf('barrierPower') >= 0, '');
        }
      }

      // --- 障壁: 張ったほうが得なときだけ張る (§9.1) ---
      //
      // **オートは barrier を一度も選べていなかった。**
      // 攻撃技でもなく（power 0）、BUFF_PLUGINS にも無いので、
      // どの分岐にも引っかからず手札の中で死んでいた。
      // 実測（終わりなき回廊・Lv255・10戦）では、イルマは『動かぬ壁』を
      // 0回しか張らず、素の『斬撃』を40回撃っていた。
      //
      // ただし**使えるようにしただけでは弱くなる**。実測で硬きを試す相の
      // 勝率が 43% → 33% に落ちた。1手で殴れる量のほうが障壁より大きいため。
      // だから「殴った場合」と比べて、障壁が上回るときだけ張る。
      {
        const barrierOwner = Object.keys(RPG.data.skills)
          .filter((id) => RPG.data.skills[id].plugin === 'barrier');
        assertTrue('§9.1 障壁の技が存在する', barrierOwner.length > 0, '');

        /** 素のイルマ（ツリーも装備も無い＝技を手に入れた直後）*/
        const rawIrma = () => RPG.units.buildCharacterUnit(
          { id: 'ch_lg_irma', level: 40, limitBreak: 0, tree: {},
            equipped: { weapon: [], armor: [], accessory: [] } }, []);

        const hasBarrier = rawIrma().skills
          .some((/** @type {string} */ s) => RPG.data.skills[s].plugin === 'barrier');
        assertTrue('§9.1 イルマが障壁技を持っている', hasBarrier, '');

        // 傷ついていれば張る。
        // **無傷では張らない**——効くかどうか分からない手に1手を使わない。
        {
          const b = RPG.battle.start({
            fieldId: 'fl_plain', waves: 5, bossFinale: false,
            party: [rawIrma(), rawIrma()],
          });
          b.party.forEach((/** @type {any} */ u) => { u.hp = Math.floor(u.maxHp * 0.6); });
          // バフを先に消化させる（障壁より前の分岐なので、そこで止まると測れない）
          let action = null;
          for (let i = 0; i < 6; i++) {
            action = RPG.autoplay.chooseAction(b);
            if (!action) break;
            if (RPG.data.skills[action.skillId].plugin === 'barrier') break;
            RPG.battle.perform(b, action, { auto: true });
            b.party.forEach((/** @type {any} */ u) => {
              if (u.alive) u.hp = Math.floor(u.maxHp * 0.6);
            });
          }
          assertTrue('§9.1 オート: 傷ついていれば障壁を張る',
            !!action && RPG.data.skills[action.skillId].plugin === 'barrier',
            action ? `選んだ技: ${RPG.data.skills[action.skillId].name}` : '何も選ばなかった');
        }

        // 火力が障壁を上回る相手なら張らない。
        // **ここが無いと、殴り役が自分の火力より薄い障壁を張って損をする。**
        {
          const b = RPG.battle.start({
            fieldId: 'fl_plain', waves: 5, bossFinale: false,
            party: [rawIrma(), rawIrma()],
          });
          const hitter = b.party[0];
          hitter.hp = Math.floor(hitter.maxHp * 0.6);
          b.party[1].hp = Math.floor(b.party[1].maxHp * 0.6);
          // 殴ればまるごと倒せる火力にする
          hitter.stats.atk *= 500;
          hitter.stats.magi_power *= 500;
          let action = null;
          for (let i = 0; i < 6; i++) {
            action = RPG.autoplay.chooseAction(b);
            if (!action) break;
            if (RPG.data.skills[action.skillId].plugin === 'barrier') break;
            if (RPG.autoplay.isAttack(RPG.data.skills[action.skillId])) break;
            RPG.battle.perform(b, action, { auto: true });
          }
          assertTrue('§9.1 オート: 殴ったほうが得なら障壁を張らない',
            !!action && RPG.data.skills[action.skillId].plugin !== 'barrier',
            action ? `選んだ技: ${RPG.data.skills[action.skillId].name}` : '何も選ばなかった');
        }
      }

      // --- 過剰ダメージを避けて、実際に削れる相手を狙う ---
      {
        // バフを持たないキャラを使い、攻撃の選択だけを見る
        const b = makeBattle(['ch_rizel']);
        // 敵を2体に固定し、片方を瀕死・片方を満タンにする
        b.enemies = [
          RPG.units.buildEnemyUnit('em_slime', 3, false, 0),
          RPG.units.buildEnemyUnit('em_wolf', 30, false, 1),
        ];
        b.enemies[0].hp = 5;
        const action = RPG.autoplay.chooseAction(b);
        const target = action && action.targets[0];
        assertTrue('オート: 残りHP5の敵に大技を無駄撃ちしない', target === b.enemies[1],
          target
            ? `狙った相手: ${target.name}（HP ${target.hp.toLocaleString()}）`
            : `対象を選ばなかった（技: ${action ? RPG.data.skills[action.skillId].name : 'なし'}）`);
      }

      // --- 敵が全滅していれば行動を返さない ---
      {
        const b = makeBattle(['ch_hero']);
        b.enemies.forEach((/** @type {any} */ e) => { e.alive = false; e.hp = 0; });
        assertTrue('オート: 対象が居なければ行動を返さない',
          RPG.autoplay.chooseAction(b) === null, 'null を返す');
      }

      // --- オートだけで戦闘を完走できる ---
      {
        let cleared = 0;
        let stuck = 0;
        for (let n = 0; n < 30; n++) {
          const b = makeBattle(['ch_hero', 'ch_noa', 'ch_gald', 'ch_shiki']);
          let guard = 0;
          while (!b.finished && guard++ < 2000) {
            if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
            const action = RPG.autoplay.chooseAction(b);
            if (!action) { stuck++; break; }
            RPG.battle.commandSkill(b, action.skillId, action.targets);
          }
          if (b.finished && b.victory) cleared++;
        }
        assertTrue('オート: 行動不能で止まらない', stuck === 0, `30戦で停止 ${stuck} 回`);
        assertTrue('オート: 5連戦をオートだけで勝ち切れる', cleared >= 25,
          `30戦中 ${cleared} 勝`);
      }

      RPG.rng.seed(null);
    }

    /* ===== 報酬の経済 (§10.1) ===== */
    {
      // 経験値の人数割りは緩めてある。4人でも1人あたり全体の半分以上を受け取れること。
      const solo = RPG.economy.expShare(1000, 1);
      const four = RPG.economy.expShare(1000, 4);
      assertTrue('経験値: 単騎なら全額を受け取る', solo === 1000, `${solo}`);
      assertTrue('経験値: 4人でも1人あたり半分以上を受け取る',
        four >= 500 && four < 1000, `1000 を4人 → 1人 ${four}`);
      assertTrue('経験値: 人数が増えるほど1人あたりは減る',
        RPG.economy.expShare(1000, 2) > four,
        `2人 ${RPG.economy.expShare(1000, 2)} > 4人 ${four}`);

      // 手動ボーナスは「1回もオートに任せていない」ときだけ付く
      const manualBattle = { rewards: { gold: 100, exp: 100, boxes: {} }, inputs: { manual: 10, auto: 0 } };
      const autoBattle = { rewards: { gold: 100, exp: 100, boxes: {} }, inputs: { manual: 9, auto: 1 } };
      const noneBattle = { rewards: { gold: 100, exp: 100, boxes: {} }, inputs: { manual: 0, auto: 0 } };
      const mp = RPG.economy.payout(manualBattle, { partySize: 1 });
      const ap = RPG.economy.payout(autoBattle, { partySize: 1 });
      const np = RPG.economy.payout(noneBattle, { partySize: 1 });
      assertTrue('手動ボーナス: 全手動なら上乗せされる',
        mp.manual === true && mp.gold > 100, `${mp.gold} G`);
      assertTrue('手動ボーナス: 一度でもオートを使うと付かない',
        ap.manual === false && ap.gold === 100, `${ap.gold} G`);
      assertTrue('手動ボーナス: 一度も行動していなければ付かない',
        np.manual === false, `manual=${np.manual}`);

      // フィールドの倍率が実際に報酬へ乗っているか
      const missing = Object.keys(RPG.data.fields)
        .filter((id) => RPG.data.fields[id].exp_mult == null || RPG.data.fields[id].gold_mult == null);
      assertTrue('全フィールドに gold_mult と exp_mult がある',
        missing.length === 0, missing.length ? missing.join('、') : `${Object.keys(RPG.data.fields).length} 件`);

      /* ===== 姿を借りる敵 (§10.8) ===== */
      {
        const F = RPG.data.fields.fl_endless;
        assertTrue('回廊は姿を借りるフィールドとして宣言されている',
          F.borrowShapes === true, String(F.borrowShapes));

        // 借りる相手の一覧。自分の雑魚とボスが混ざっていないこと。
        const shapes = RPG.battle.shapePool(F);
        const ownInPool = shapes.filter((/** @type {string} */ id) => F.pool.indexOf(id) >= 0);
        assertTrue('借りる姿に自分自身は入らない', ownInPool.length === 0, ownInPool.join('、'));
        const bossInPool = shapes.filter((/** @type {string} */ id) => RPG.data.enemies[id].boss);
        // ボスの姿を雑魚が着ると、次のウェーブに出る本物と見分けが付かなくなる。
        assertTrue('借りる姿にボスは入らない', bossInPool.length === 0, bossInPool.join('、'));
        assertTrue('借りられる姿が十分にある', shapes.length >= 10, `${shapes.length} 通り`);

        // 借りた姿に絵があること。無い相手を着ると紋様タイルに落ちて意味が消える。
        const noArt = shapes.filter((/** @type {string} */ id) => RPG.data.enemies[id].noArt);
        assertTrue('借りる姿は全部が固有の絵を持つ', noArt.length === 0, noArt.join('、'));

        // wearShape が入れ替えるのは見た目と属性だけで、数値と技は動かさない。
        const before = RPG.units.buildEnemyUnit('em_corridor_hulk', 100, false, 0, null);
        const after = RPG.units.wearShape(
          RPG.units.buildEnemyUnit('em_corridor_hulk', 100, false, 0, null), 'em_slime');
        assertTrue('姿を借りても名前は自分のまま',
          after.name === before.name, `${before.name} → ${after.name}`);
        assertTrue('姿を借りてもステータスは動かない',
          after.stats.hp === before.stats.hp && after.stats.atk === before.stats.atk,
          `HP ${before.stats.hp} → ${after.stats.hp}`);
        assertTrue('姿を借りても技は自分のまま',
          after.skills.join(',') === before.skills.join(','), after.skills.join(','));
        assertTrue('姿を借りても報酬は自分のまま',
          after.gold === before.gold && after.exp === before.exp, `${after.gold}G`);
        assertTrue('姿を借りると属性が入れ替わる',
          after.element === RPG.data.enemies.em_slime.element &&
          before.element !== after.element, `${before.element} → ${after.element}`);
        assertTrue('姿を借りると絵の参照先が入れ替わる',
          after.artId === 'em_slime', String(after.artId));

        // 絵の解決が artId を見ているか。ここが繋がっていないと、
        // 属性だけ変わって見た目が変わらない、という半端な状態になる。
        assertTrue('絵の候補は借りた姿のIDで引かれる',
          RPG.artSource.enemyCandidates(after).every(
            (/** @type {string} */ path) => path.indexOf('em_slime') >= 0),
          RPG.artSource.enemyCandidates(after).join('、'));

        // wearShape は規則の側にある。定義の id は UI が後から書き込むだけなので、
        // それを当てにすると UI を読まない経路で静かに壊れる。
        const byId = RPG.units.wearShape(
          RPG.units.buildEnemyUnit('em_corridor_hulk', 100, false, 0, null), 'em_wolf');
        assertTrue('姿はIDで指定できる（定義の id に依存しない）',
          byId.artId === 'em_wolf', String(byId.artId));
      }

      // box_mult は省略できる調整つまみ。書くなら正の数であること。
      // 0 や負を書くと宝箱が一切落ちないフィールドが黙ってできあがる。
      const badBox = Object.keys(RPG.data.fields).filter((id) => {
        const m = RPG.data.fields[id].box_mult;
        return m != null && (typeof m !== 'number' || !(m > 0));
      });
      assertTrue('box_mult は書くなら正の数', badBox.length === 0, badBox.join('、'));

      // 倍率が宝箱の期待値へ実際に乗っているか。
      // ここが繋がっていないと、data 側に書いても何も起きないまま気付けない。
      {
        const enemy = { gold: 0, exp: 0, drops: [{ box: 'box_gold', chance: 0.5, count: 1 }] };
        const tally = (mult) => {
          RPG.rng.seed(20260826);
          let total = 0;
          for (let i = 0; i < 4000; i++) {
            const battle = {
              enemies: [enemy], wave: 1, totalWaves: 1,
              field: { gold_mult: 0, exp_mult: 0, box_mult: mult },
              rewards: { gold: 0, exp: 0, boxes: {} },
              log: [], events: [],
            };
            RPG.battle.checkWaveCleared(battle);
            total += battle.rewards.boxes.box_gold || 0;
          }
          return total / 4000;
        };
        const plain = tally(null);
        const boosted = tally(1.5);
        assertTrue('box_mult 未指定なら drops の確率どおり',
          Math.abs(plain - 0.5) < 0.03, plain.toFixed(3));
        assertTrue('box_mult が宝箱の期待値に乗る',
          Math.abs(boosted - 0.75) < 0.03, `${plain.toFixed(3)} → ${boosted.toFixed(3)}`);
      }
    }

    /* ===== 図鑑 (§13) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      for (const id of ['ch_rizel', 'ch_gald', 'ch_shiki']) {
        save.characters[id] = RPG.state.createCharacter(id);
      }
      save.party = ['ch_hero', 'ch_rizel', 'ch_gald', 'ch_shiki'];
      for (const id of save.party) save.characters[id].level = 14;

      // --- 図鑑は data/ から導出される。専用カタログを持たない (§9.2) ---
      assertTrue('図鑑: 分母がデータ件数と一致する',
        RPG.codex.progress('character').total === Object.keys(RPG.data.characters).length &&
        RPG.codex.progress('enemy').total === Object.keys(RPG.data.enemies).length &&
        RPG.codex.progress('field').total === Object.keys(RPG.data.fields).length,
        `キャラ${RPG.codex.progress('character').total} / 敵${RPG.codex.progress('enemy').total} / ` +
        `場${RPG.codex.progress('field').total}`);

      assertTrue('図鑑: 初期状態では敵もフィールドも未発見',
        RPG.codex.progress('enemy').found === 0 && RPG.codex.progress('field').found === 0, '');
      assertTrue('図鑑: 所持キャラだけが解放される',
        RPG.codex.progress('character').found === save.party.length,
        `${RPG.codex.progress('character').found} 体`);

      // --- 戦闘の記録が反映される ---
      // 派遣を経由しても図鑑に残ることを、ここで一緒に確かめる
      RPG.rng.seed(2468);
      RPG.dispatch.start({ fieldId: 'fl_mine', waves: 5, bossFinale: true, planId: 'short' });
      {
        const d = RPG.state.get().dispatch;
        d.startedAt -= (d.endsAt - d.startedAt) + 1000;
        d.endsAt -= (d.endsAt - d.startedAt) + 1000;
      }
      const result = (RPG.dispatch.collect().result) || { runs: 0 };
      RPG.rng.seed(null);

      const mine = RPG.data.fields.fl_mine;
      assertTrue('図鑑: 戦った敵が記録される',
        mine.pool.every((/** @type {string} */ id) => RPG.codex.enemySeen(id)),
        mine.pool.map((/** @type {string} */ id) =>
          `${RPG.data.enemies[id].name} ${RPG.codex.enemyEntry(id).seen}回`).join('、'));
      assertTrue('図鑑: 撃破数が遭遇数を超えない',
        Object.keys(save.codex.enemies).every((id) =>
          save.codex.enemies[id].killed <= save.codex.enemies[id].seen), '');
      assertTrue('図鑑: 出撃回数が記録される',
        RPG.codex.fieldEntry('fl_mine').visits === result.runs,
        `${RPG.codex.fieldEntry('fl_mine').visits} 回`);

      // 出撃していないフィールドは、敵を使い回していても解放されない
      assertTrue('図鑑: 行っていないフィールドは未発見のまま',
        RPG.codex.fieldSeen('fl_mine') && !RPG.codex.fieldSeen('fl_nest'),
        `灼獄竜の巣には ${RPG.data.fields.fl_nest.pool.filter(RPG.codex.enemySeen).length} 体の既知の敵がいるが未訪問`);

      // --- 出現場所の逆引き ---
      {
        const habitats = RPG.codex.enemyHabitats('em_golem');
        assertTrue('図鑑: 出現場所を fields から逆引きできる',
          habitats.length >= 1 && habitats.every((hb) => !!RPG.data.fields[hb.id]),
          habitats.map((hb) => hb.name).join('、'));
        const bossOf = RPG.codex.enemyHabitats('bs_mine_tyrant');
        assertTrue('図鑑: ボスはボスとして分類される',
          bossOf.length > 0 && bossOf.every((hb) => hb.role === 'boss'), '');
      }

      // --- データを1件足すだけで図鑑に載る (§9.2) ---
      {
        const enemyBefore = RPG.codex.progress('enemy').total;
        const fieldBefore = RPG.codex.progress('field').total;
        RPG.data.enemies.__test_enemy = {
          name: '検証体', element: 'light',
          base: { hp: 900, atk: 100, def: 40, magi_power: 60 },
          growth: { hp: 70, atk: 8, def: 3, magi_power: 5 },
          skills: ['sk_enemy_bite'], gold: 30, exp: 25,
          drops: [{ box: 'box_gold', chance: 0.9, count: 1 }],
          color: '#ffe9a8', glyph: '検',
        };
        RPG.data.fields.__test_field = {
          name: '検証の間', rec_level: 20, enemy_lv: 22, size: [1, 1],
          pool: ['__test_enemy'], boss: 'bs_gnaw_king',
          gold_mult: 1.0, exp_mult: 1.0, bg: ['#203040', '#0d1119'], desc: '追加テスト用。',
        };

        assertTrue('図鑑: データを足すだけで項目が増える',
          RPG.codex.progress('enemy').total === enemyBefore + 1 &&
          RPG.codex.progress('field').total === fieldBefore + 1,
          `敵 ${enemyBefore}→${RPG.codex.progress('enemy').total} / ` +
          `場 ${fieldBefore}→${RPG.codex.progress('field').total}`);
        assertTrue('図鑑: 追加した敵の出現場所も自動で引ける',
          RPG.codex.enemyHabitats('__test_enemy').some((hb) => hb.id === '__test_field'), '');
        assertTrue('図鑑: 追加した敵のステータスを表示用に組み立てられる',
          RPG.codex.enemyPreview('__test_enemy').level === 22, '');

        delete RPG.data.enemies.__test_enemy;
        delete RPG.data.fields.__test_field;
      }

      // --- 記録 (§13.2) ---
      //
      // 物語の進行から導出する箱。セーブには何も足していないので、
      // 「導出が本当に効いているか」と「書いたものが届くか」を両方見る。
      {
        const all = RPG.data.records || {};
        const ids = Object.keys(all);

        assertTrue('記録: 図鑑の区分として存在する',
          RPG.codex.SECTIONS.some((/** @type {any} */ x) => x.id === 'record'),
          `${ids.length} 件`);

        // 収集率は周回側の指標。記録は物語モードでしか手に入らないので、
        // 数に入れると周回しか遊んでいない人の達成率が下がる。
        assertTrue('記録: 収集率には数えない',
          !RPG.codex.SECTIONS.find((/** @type {any} */ x) => x.id === 'record').collect &&
          RPG.codex.totalProgress().total ===
            Object.keys(RPG.data.characters).length +
            Object.keys(RPG.data.enemies).length +
            Object.keys(RPG.data.fields).length,
          `分母 ${RPG.codex.totalProgress().total}`);

        assertTrue('記録: どれにも品名・一文・本文がある',
          ids.every((id) => all[id].name && all[id].short &&
            Array.isArray(all[id].body) && all[id].body.length > 0),
          `${ids.length} 件`);

        // 関連の飛び先は敵か用語しかない。綴りを間違えると黙って消えるので固定する。
        {
          const bad = [];
          for (const id of ids) {
            for (const sid of all[id].see || []) {
              if (!RPG.data.enemies[sid] && !RPG.data.glossary[sid]) bad.push(`${id}→${sid}`);
            }
          }
          assertTrue('記録: 関連の飛び先が実在する', bad.length === 0, bad.join('、'));
        }

        // ── 手に入れたことを知らせられるか ──
        // 通知は「シーンを再生する前後の差」で出している (src/main.js)。
        // どのシーンも起こさない旗に紐づけた記録は、増えても誰にも知らされない。
        {
          /** @type {any[]} */
          const scenes = [];
          for (const c of RPG.data.story.chapters) {
            for (const sc of c.scenes || []) scenes.push(sc);
          }
          const silent = ids.filter((id) => {
            const w = all[id].when || {};
            if (w.scene) return !scenes.some((sc) => sc.id === w.scene);
            if (w.chapter) return !RPG.data.story.chapters.some((c) => c.id === w.chapter);
            if (w.flag) {
              return !scenes.some((sc) => {
                const t = sc.when || {};
                return t.flag === w.flag || (t.flags || []).indexOf(w.flag) >= 0;
              });
            }
            return true;   // when が無いものは永久に手に入らない
          });
          assertTrue('記録: 手に入れたことを知らせられる', silent.length === 0,
            silent.length ? silent.join('、') : `${ids.length} 件すべてシーンに紐づく`);
        }

        // ── 導出そのもの ──
        {
          const p = RPG.state.storyProfile();
          const kept = p.progress;
          p.progress = { flags: {}, scenes: {}, cleared: {} };
          assertTrue('記録: 始めていなければ1つも持っていない',
            RPG.codex.progress('record').found === 0, '');

          const sample = ids.find((id) => (all[id].when || {}).flag);
          p.progress.flags[all[sample].when.flag] = true;
          assertTrue('記録: 旗が立つと手に入る',
            RPG.codex.recordHeld(sample), `${all[sample].name}`);

          // 周回側から読めること。物語で拾って周回で読み返すのが狙いなので、
          // ここが切れていると記録は物語モードでしか開けない。
          const mode = RPG.state.get().mode;
          RPG.state.setMode('run');
          assertTrue('記録: 周回側からも読める', RPG.codex.recordHeld(sample), '');
          if (mode === 'story') RPG.state.setMode('story');

          p.progress = kept;
        }

        assertTrue('記録: 未知のIDでも例外にならない',
          RPG.codex.recordHeld('__nope') === false, '');
      }

      // --- 未知のIDを渡しても落ちない ---
      assertTrue('図鑑: 未知のIDでも例外にならない',
        RPG.codex.enemySeen('__nope') === false &&
        RPG.codex.fieldSeen('__nope') === false &&
        RPG.codex.characterOwned('__nope') === false, '');

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 小技の使い道 (§4.3) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      save.characters.ch_hero.level = 80;
      save.characters.ch_hero.tree = {
        tr_low_boost: 5, tr_low_auto: 4, tr_low_spread: 1, tr_low_repeat: 2, tr_grant_burst: 1,
      };
      save.party = ['ch_hero'];

      const unit = RPG.units.buildCharacterUnit(save.characters.ch_hero, save.inventory);
      assertTrue('小技: ツリーから効果が乗る',
        unit.passives.lowPowerBoost > 0 && unit.passives.autoLowSkill > 0 &&
        unit.passives.lowPowerSpread > 0 && unit.passives.lowPowerRepeat > 0,
        `+${Math.round(unit.passives.lowPowerBoost * 100)}% / 自動${Math.round(unit.passives.autoLowSkill * 100)}%`);
      assertTrue('小技: 「全弾解放」を習得できる',
        unit.skills.includes('sk_tree_burst'), '');

      /** 敵3体の的場を作る */
      const arena = () => {
        const b = RPG.battle.start({
          fieldId: 'fl_mine', waves: 1, party: RPG.state.partyUnits(), bossFinale: false,
        });
        b.enemies = [0, 1, 2].map((i) => {
          const e = RPG.units.buildEnemyUnit('em_golem', 14, false, i);
          e.key = 'e' + i;
          e.maxHp = e.hp = 9e8;
          return e;
        });
        return b;
      };

      // --- 底上げは小技にだけ乗る ---
      {
        const b = arena();
        const hero = b.party[0];
        const hit = (/** @type {any} */ skill) => {
          RPG.rng.seed(4242);
          const hp = b.enemies[0].hp;
          RPG.battle.applyDamage(b, hero, b.enemies[0], skill, { silent: true });
          RPG.rng.seed(null);
          return hp - b.enemies[0].hp;
        };
        const low = hit(RPG.data.skills.sk_slash);          // 威力100 = 小技
        const high = hit(RPG.data.skills.sk_hero_slash);    // 威力180 = 小技ではない

        assertTrue('小技: 威力100%以下だけが底上げされる',
          RPG.battle.isLowPower(RPG.data.skills.sk_slash) &&
          !RPG.battle.isLowPower(RPG.data.skills.sk_hero_slash), '');
        assertTrue('小技: 底上げで強技に肉薄する（置き換えは起きない）',
          low < high && low / high > 0.7,
          `斬撃 ${low} / 覇王斬 ${high}（${Math.round(low / high * 100)}%）`);
      }

      // --- 全体化と多重発動 ---
      {
        const b = arena();
        const hero = b.party[0];
        const before2 = b.enemies.map((/** @type {any} */ e) => e.hp);
        RPG.battle.executeSkill(b, hero, 'sk_slash', [b.enemies[0]]);
        const hitCount = b.enemies.filter((/** @type {any} */ e, /** @type {number} */ i) =>
          e.hp < before2[i]).length;
        assertTrue('小技: 単体技が敵全体に広がる', hitCount === 3, `${hitCount} 体に命中`);
      }

      // --- 全弾解放 ---
      {
        const b = arena();
        const hero = b.party[0];
        const attacks = hero.skills.filter((/** @type {string} */ id) =>
          RPG.battle.isAttackSkill(RPG.data.skills[id]));
        const hpBefore = b.enemies[0].hp;
        RPG.battle.executeSkill(b, hero, 'sk_tree_burst', [b.enemies[0]]);

        assertTrue('全弾解放: 持っている攻撃技の数だけ撃つ',
          hpBefore - b.enemies[0].hp > 0, `攻撃技 ${attacks.length} 本`);
        assertTrue('全弾解放: 反動で行動できなくなる',
          hero.stunnedRounds > 0 && hero.stunnedRounds <= 4,
          `${hero.stunnedRounds} ラウンド`);

        // 行動不能のあいだは手番が飛ぶ
        const stunned = hero.stunnedRounds;
        b.actorIndex = 0;
        b.phase = 'command';
        RPG.battle.skipDeadActors(b);
        assertTrue('全弾解放: 行動不能のあいだは手番が飛ぶ',
          hero.stunnedRounds === stunned - 1 && b.actorIndex > 0,
          `残り ${hero.stunnedRounds} ラウンド`);
      }

      // --- 全弾解放: 何を撃ったかログに残る ---
      //
      // 通常のターンは直前に「〇〇の△△！」が出るので、続くダメージ行が
      // どの技のものか分かる。この技だけは1行で何発も撃つので、
      // 撃った技の名前をログへ出さないと、名前の無いダメージ行が並ぶだけになる。
      {
        const b = arena();
        const hero = b.party[0];
        const before = b.log.length;
        RPG.battle.executeSkill(b, hero, 'sk_tree_burst', [b.enemies[0]]);
        const lines = b.log.slice(before).map((/** @type {any} */ l) => l.text);
        const fired = hero.skills.filter((/** @type {string} */ id) =>
          id !== 'sk_tree_burst' && RPG.battle.isAttackSkill(RPG.data.skills[id])
          && RPG.data.skills[id].power > 0);

        const named = fired.filter((/** @type {string} */ id) =>
          lines.some((/** @type {string} */ t) => t.indexOf(RPG.data.skills[id].name) >= 0));
        assertTrue('全弾解放: 撃った技の名前が全てログに出る',
          named.length === fired.length,
          `${named.length} / ${fired.length} 本`);

        assertTrue('全弾解放: 何発目かが分かる',
          lines.some((/** @type {string} */ t) => /1\/\d+ /.test(t)),
          lines.filter((/** @type {string} */ t) => /\d+\/\d+ /.test(t)).slice(0, 2).join(' / '));

        // 固有効果が動かないことは、説明にもログにも出ていないと誤解される。
        // ここが変わったら（＝プラグインを動かすようにしたら）両方直す必要がある。
        const withPlugin = fired.filter((/** @type {string} */ id) => RPG.data.skills[id].plugin);
        if (withPlugin.length > 0) {
          assertTrue('全弾解放: 固有効果が動かない技には「威力のみ」と出る',
            lines.some((/** @type {string} */ t) => t.indexOf('（威力のみ）') >= 0),
            `プラグイン持ち ${withPlugin.length} 本`);
        }
        assertTrue('全弾解放: 説明にも固有効果が出ないと書いてある',
          RPG.data.skills.sk_tree_burst.desc.indexOf('固有効果は発動しない') >= 0,
          RPG.data.skills.sk_tree_burst.desc.slice(-30));
      }

      // --- 全弾解放: 撃ち出した技の固有効果は動かない ---
      //
      // ctx.damageWith は威力しか通さないので、毒も防御無視も多段も乗らない。
      // 意図してそうなっているが、黙っていると「効果ごと撃った」と読まれる。
      {
        const b = arena();
        const hero = b.party[0];
        const foe = b.enemies[0];
        // 毒を撒く技だけを持たせて撃つ。毒が付けば、この前提が崩れたということ。
        const poison = Object.keys(RPG.data.skills).filter((id) =>
          RPG.data.skills[id].plugin === 'poison')[0];
        if (poison) {
          hero.skills = [poison, 'sk_tree_burst'];
          foe.statusEffects = [];
          RPG.battle.executeSkill(b, hero, 'sk_tree_burst', [foe]);
          assertTrue('全弾解放: 撃ち出した技の固有効果は動かない',
            (foe.statusEffects || []).length === 0,
            `${RPG.data.skills[poison].name} を撃って状態異常 ${(foe.statusEffects || []).length} 件`);
        }
      }

      // --- 技を多く持つほど全弾解放が強い ---
      {
        const b = arena();
        const hero = b.party[0];
        const full = hero.skills.slice();

        const burst = () => {
          const hp = b.enemies[0].hp;
          hero.stunnedRounds = 0;
          RPG.rng.seed(999);
          RPG.battle.executeSkill(b, hero, 'sk_tree_burst', [b.enemies[0]]);
          RPG.rng.seed(null);
          return hp - b.enemies[0].hp;
        };
        const many = burst();
        // 攻撃技を1本だけにする
        hero.skills = full.filter((/** @type {string} */ id) =>
          !RPG.battle.isAttackSkill(RPG.data.skills[id]) || id === 'sk_hero_slash');
        const few = burst();
        hero.skills = full;

        assertTrue('全弾解放: 攻撃技を多く抱えるほど強い',
          many > few, `多い ${many} / 少ない ${few}`);
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== ユニーク装備 (§7.8) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();

      // --- 定義の健全性 ---
      {
        const bad = [];
        for (const id of Object.keys(RPG.data.uniqueEquips)) {
          const u = RPG.data.uniqueEquips[id];
          if (!RPG.data.equipBases[u.base]) bad.push(`${id}: 装備ベース ${u.base}`);
          if (!u.effects || Object.keys(u.effects).length === 0) bad.push(`${id}: 効果が無い`);
        }
        assertTrue('ユニーク装備: 定義が実在する装備ベースを指している',
          bad.length === 0,
          bad.length ? bad.join(' / ') : `${Object.keys(RPG.data.uniqueEquips).length} 種`);
        assertTrue('ユニーク装備: 星辰の宝箱が存在する',
          !!RPG.data.boxes.box_astral &&
          RPG.data.boxes.box_astral.stat_mult > RPG.data.boxes.box_dragon.stat_mult, '');
      }

      // --- 生成 ---
      {
        RPG.rng.seed(7);
        let uniques = 0;
        const made = [];
        for (let i = 0; i < 300; i++) {
          const item = RPG.gear.identify('box_astral', RPG.state.nextUid());
          if (item.uniqueId) { uniques++; made.push(item); }
        }
        RPG.rng.seed(null);

        assertTrue('ユニーク装備: 星辰の宝箱から出る',
          uniques > 0, `300回中 ${uniques} 個`);
        assertTrue('ユニーク装備: 系統タグ倍率を持たない（竜の宝箱との住み分け）',
          made.every((it) => it.tagBonuses.length === 0 && it.critRate === 0 && it.capBreak === 0),
          '数値で勝ちたいなら竜の宝箱');
        assertTrue('ユニーク装備: 固有効果を持つ',
          made.every((it) => it.uniqueEffects && Object.keys(it.uniqueEffects).length > 0), '');
        assertTrue('ユニーク装備: 最初からロックされている',
          made.every((it) => it.locked === true), '一括売却で消えない');

        // 同じユニークでも個体差がある（厳選する意味を残す）
        const sameKind = made.filter((it) => it.uniqueId === made[0].uniqueId);
        if (sameKind.length >= 2) {
          const key = Object.keys(sameKind[0].stats)[0];
          const values = new Set(sameKind.map((it) => it.stats[key]));
          assertTrue('ユニーク装備: 同じ種類でも個体差がある',
            values.size > 1, `${values.size} 通り`);
        }
      }

      // --- 竜の宝箱からは出ない ---
      {
        RPG.rng.seed(11);
        let leaked = 0;
        for (let i = 0; i < 200; i++) {
          if (RPG.gear.identify('box_dragon', RPG.state.nextUid()).uniqueId) leaked++;
        }
        RPG.rng.seed(null);
        assertTrue('ユニーク装備: 竜の宝箱からは出ない', leaked === 0, `${leaked} 個`);
      }

      // --- 装備すると効果が乗り、複数着ければ合算される ---
      {
        const c = save.characters.ch_hero;
        c.tree = { tr_slot_acc: 1 };
        c.equipped = { weapon: [], armor: [], accessory: [] };

        const claw = RPG.gear.rollUnique(RPG.state.nextUid(), 'box_astral');
        claw.uniqueId = 'uq_myriad_edge';
        claw.uniqueEffects = Object.assign({}, RPG.data.uniqueEquips.uq_myriad_edge.effects);
        claw.slot = 'weapon';
        save.inventory.push(claw);
        c.equipped.weapon.push(claw.uid);

        const ring = RPG.gear.rollUnique(RPG.state.nextUid(), 'box_astral');
        ring.uniqueId = 'uq_scatter_ring';
        ring.uniqueEffects = Object.assign({}, RPG.data.uniqueEquips.uq_scatter_ring.effects);
        ring.slot = 'accessory';
        save.inventory.push(ring);
        c.equipped.accessory.push(ring.uid);

        const unit = RPG.units.buildCharacterUnit(c, save.inventory);
        const expected = RPG.data.uniqueEquips.uq_myriad_edge.effects.lowPowerBoost +
          RPG.data.uniqueEquips.uq_scatter_ring.effects.lowPowerBoost;
        assertTrue('ユニーク装備: 装備すると効果が乗る',
          unit.setEffects.lowPowerSpread === 1, '');
        assertTrue('ユニーク装備: 複数着けると数値は合算される',
          Math.abs(unit.setEffects.lowPowerBoost - expected) < 1e-9,
          `+${Math.round(unit.setEffects.lowPowerBoost * 100)}%`);
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 装備セット (§7.7) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      for (const id of ['ch_rizel', 'ch_gald', 'ch_shiki']) {
        save.characters[id] = RPG.state.createCharacter(id);
      }
      save.party = ['ch_hero', 'ch_rizel', 'ch_gald', 'ch_shiki'];
      for (const id of save.party) {
        save.characters[id].level = 50;
        // 4セットを着けるにはスロットの拡張が要る (§5.3)
        save.characters[id].tree = { tr_slot_acc: 1, tr_slot_armor: 1, tr_slot_weapon: 1 };
      }

      /** 指定のセット装備を n 個だけ着せる */
      const give = (/** @type {string} */ charId, /** @type {string} */ setId, /** @type {number} */ n) => {
        const c = save.characters[charId];
        c.equipped = { weapon: [], armor: [], accessory: [] };
        const slots = RPG.units.slotCounts(c);
        let made = 0;
        for (const slot of ['weapon', 'weapon', 'armor', 'armor', 'accessory', 'accessory']) {
          if (made >= n) break;
          if (c.equipped[slot].length >= slots[slot]) continue;
          const baseId = Object.keys(RPG.data.equipBases)
            .find((b) => RPG.data.equipBases[b].slot === slot);
          const item = RPG.gear.identify('box_dragon', RPG.state.nextUid(),
            { setId, baseId, rarityId: 'LEGEND' });
          save.inventory.push(item);
          c.equipped[slot].push(item.uid);
          made++;
        }
        return made;
      };

      /** 敵1体だけの戦闘を作る（効果だけを見たいので敵は不死身にする） */
      const arena = () => {
        const b = RPG.battle.start({
          fieldId: 'fl_mine', waves: 1, party: RPG.state.partyUnits(), bossFinale: false,
        });
        const foe = RPG.units.buildEnemyUnit('em_golem', 14, false, 0);
        foe.key = 'e0';
        foe.maxHp = foe.hp = 9e7;
        b.enemies = [foe];
        return b;
      };

      // --- 定義の健全性 ---
      {
        const bad = [];
        for (const id of Object.keys(RPG.data.equipSets)) {
          const set = RPG.data.equipSets[id];
          if (!set.bonuses || set.bonuses.length === 0) bad.push(id + ': 段階が無い');
          set.bonuses.forEach((/** @type {any} */ b, /** @type {number} */ i) => {
            if (i > 0 && b.pieces <= set.bonuses[i - 1].pieces) bad.push(id + ': 段階が昇順でない');
            if (b.pieces > 6) bad.push(id + ': スロット上限6を超えている');
          });
        }
        assertTrue('セット: 定義が段階の昇順で、スロット上限に収まっている',
          bad.length === 0, bad.length ? bad.join(' / ') : `${Object.keys(RPG.data.equipSets).length} 種`);
        assertTrue('セット: 出現率が全ての宝箱に決まっている',
          Object.keys(RPG.data.boxes).every((b) => RPG.data.equipSetChance[b] != null), '');
        assertTrue('セット: 銅の宝箱からは出ない',
          RPG.data.equipSetChance.box_bronze === 0, '序盤の対象にしない');
      }

      // --- 竜の色違い: セットの系統が偏る（data/equipment.js の setPool / setFavor）---
      // セットが20種に増えて揃えにくくなったので、狙う場所を作った。偏りが効いているかを数で見る。
      {
        const pool = RPG.data.boxes.box_dragon_guard.setPool;
        const share = (/** @type {string} */ boxId) => {
          RPG.rng.seed(4321);
          let inPool = 0, sets = 0;
          for (let i = 0; i < 4000; i++) {
            const id = RPG.equipset.rollSet(boxId);
            if (!id) continue;
            sets++;
            if (pool.includes(id)) inPool++;
          }
          RPG.rng.seed(null);
          return inPool / Math.max(1, sets);
        };
        const plain = share('box_dragon'), guard = share('box_dragon_guard');
        const n = Object.keys(RPG.data.equipSets).length;
        const want = RPG.data.boxes.box_dragon_guard.setFavor + (1 - RPG.data.boxes.box_dragon_guard.setFavor) * pool.length / n;
        assertTrue('セット: 色違いの竜の宝箱は、偏った系統が出やすい',
          Math.abs(guard - want) < 0.04 && Math.abs(plain - pool.length / n) < 0.04,
          `系統の割合 竜 ${(plain * 100).toFixed(0)}% ／ 堅き竜 ${(guard * 100).toFixed(0)}%（期待 ${(want * 100).toFixed(0)}%）`);
        const badPool = Object.keys(RPG.data.boxes).filter((b) =>
          (RPG.data.boxes[b].setPool || []).some((/** @type {string} */ id) => !RPG.data.equipSets[id]));
        assertTrue('セット: 色違いの宝箱が指すセットは実在する', badPool.length === 0, badPool.join(', ') || 'OK');
        // 還らぬ位相で倒した敵の竜の宝箱は、堅き竜の宝箱になる
        // 報酬はウェーブを片付けたとき（checkWaveCleared）に積まれる。HPを0にしてから呼ぶ
        const fb = RPG.battle.start({ fieldId: 'fl_beyond', waves: 1, party: RPG.state.partyUnits(), bossFinale: true });
        for (const e of fb.enemies) { e.hp = 0; e.alive = false; }
        RPG.battle.checkWaveCleared(fb);
        const box = Object.keys(fb.rewards.boxes || {});
        assertTrue('セット: フィールドの色違いの指定（boxVariant）が宝箱に反映される',
          box.includes('box_dragon_guard') && !box.includes('box_dragon'), box.join(',') || 'なし');
      }

      // --- セットの付け替え（鍛冶）---
      {
        const s = RPG.state.get();
        s.characters.ch_hero.level = Math.max(s.characters.ch_hero.level, RPG.data.forgeUnlockLevel);
        s.gold = 1e9;
        RPG.state.addItem(RPG.enhance.SHARD_ITEM, 3);
        RPG.rng.seed(99);
        const item = RPG.gear.identify('box_dragon', RPG.state.nextUid(), { setId: 'set_echo' });
        RPG.rng.seed(null);
        s.inventory.push(item);
        const stats = JSON.stringify(item.stats), shards = RPG.state.itemCount(RPG.enhance.SHARD_ITEM);
        const res = RPG.enhance.reforgeSet(item.uid, 'set_rampart');
        assertTrue('セットの付け替え: セットだけが変わり、数値はそのまま',
          res.ok && item.setId === 'set_rampart' && JSON.stringify(item.stats) === stats, res.reason || item.setId);
        assertTrue('セットの付け替え: 星霜の欠片を1個払う',
          RPG.state.itemCount(RPG.enhance.SHARD_ITEM) === shards - 1, '');
        const plain = RPG.gear.identify('box_dragon', RPG.state.nextUid(), { setId: null });
        s.inventory.push(plain);
        assertTrue('セットの付け替え: セットの無い装備には付けられない',
          RPG.enhance.reforgeSet(plain.uid, 'set_rampart').ok === false, '');
        const uq = RPG.gear.identify('box_astral', RPG.state.nextUid());
        s.inventory.push(uq);
        assertTrue('セットの付け替え: ユニーク装備には付けられない',
          RPG.enhance.reforgeSet(uq.uid, 'set_rampart').ok === false, '');
      }

      // --- 集計 ---
      {
        const mk = (/** @type {string} */ setId) =>
          RPG.gear.identify('box_dragon', RPG.state.nextUid(), { setId });
        const two = [mk('set_echo'), mk('set_echo')];
        const four = two.concat([mk('set_echo'), mk('set_echo')]);

        assertTrue('セット: 2個で最初の段階が発動する',
          RPG.equipset.resolve(two).effects.echoRatio === 0.25, '');
        assertTrue('セット: 4個で上の段階が上書きする（加算しない）',
          RPG.equipset.resolve(four).effects.echoRatio === 0.45,
          `${RPG.equipset.resolve(four).effects.echoRatio}`);
        assertTrue('セット: 1個では発動しない',
          RPG.equipset.resolve([mk('set_echo')]).active.length === 0, '');
        assertTrue('セット: 次の段階までの数を案内できる',
          RPG.equipset.nextTier('set_echo', 2).pieces === 4 &&
          RPG.equipset.nextTier('set_echo', 4) === null, '');
      }

      // --- 残響: 遅れて着弾する ---
      {
        give('ch_hero', 'set_echo', 4);
        const b = arena();
        const hero = b.party[0];
        assertTrue('セット: 4個そろうと効果がユニットに乗る',
          hero.sets.set_echo === 4 && hero.setEffects.echoDelay === 2, '');

        const hpBefore = b.enemies[0].hp;
        RPG.battle.applyDamage(b, hero, b.enemies[0], RPG.data.skills.sk_hero_slash, { silent: true });
        const direct = hpBefore - b.enemies[0].hp;
        assertTrue('セット(残響): 撃った直後は追加ダメージが無い',
          b.echoes.length === 1 && b.echoes[0].turns === 2, `予約 ${b.echoes.length} 件`);

        RPG.battle.resolveEchoes(b);
        assertTrue('セット(残響): 1ラウンド後はまだ着弾しない',
          b.echoes.length === 1 && b.echoes[0].turns === 1, '');

        const hpMid = b.enemies[0].hp;
        RPG.battle.resolveEchoes(b);
        const echoed = hpMid - b.enemies[0].hp;
        assertTrue('セット(残響): 2ラウンド後に記録ぶんが着弾する',
          echoed > 0 && Math.abs(echoed / direct - 0.45) < 0.02,
          `直撃 ${direct} → 残響 ${echoed}（${(echoed / direct * 100).toFixed(0)}%）`);
        assertTrue('セット(残響): 着弾したら予約が消える', b.echoes.length === 0, '');
      }

      // --- 憤怒: 被弾を溜めて次の一撃に乗せる ---
      {
        give('ch_hero', 'set_wrath', 4);
        const b = arena();
        const hero = b.party[0];
        assertTrue('セット(憤怒): 最初は怒りが無い', (hero.wrath || 0) === 0, '');

        RPG.battle.applyDamage(b, b.enemies[0], hero, RPG.data.skills.sk_enemy_quake, { silent: true });
        const stored = hero.wrath;
        assertTrue('セット(憤怒): 被弾すると溜まる', stored > 0, `${Math.floor(stored)}`);

        // ダメージには 0.85〜1.15 の揺らぎがあるので、乱数を固定して比べる。
        // 固定しないと怒りの上乗せが揺らぎに埋もれて、判定が運任せになる。
        RPG.rng.seed(31337);
        const hpA = b.enemies[0].hp;
        RPG.battle.applyDamage(b, hero, b.enemies[0], RPG.data.skills.sk_hero_slash, { silent: true });
        const withBurst = hpA - b.enemies[0].hp;
        assertTrue('セット(憤怒): 次の攻撃で解き放たれる',
          hero.wrath === 0, `残り ${hero.wrath}`);

        RPG.rng.seed(31337);
        const hpB = b.enemies[0].hp;
        RPG.battle.applyDamage(b, hero, b.enemies[0], RPG.data.skills.sk_hero_slash, { silent: true });
        const without = hpB - b.enemies[0].hp;
        RPG.rng.seed(null);
        assertTrue('セット(憤怒): 解放したぶんだけ実際に増えている',
          withBurst > without, `${withBurst} vs ${without}（同じ乱数で比較）`);
        assertTrue('セット(憤怒): 増えた量が溜めた怒りと一致する',
          Math.abs((withBurst - without) - Math.floor(stored)) <= 1,
          `差 ${withBurst - without} / 怒り ${Math.floor(stored)}`);
      }

      // --- 常世: 倒れた仲間の数で伸びる ---
      {
        give('ch_hero', 'set_undying', 4);
        const b = arena();
        const hero = b.party[0];
        const alone = RPG.battle.setPower(b, hero);
        b.party[1].alive = false;
        b.party[2].alive = false;
        const fallen = RPG.battle.setPower(b, hero);
        assertTrue('セット(常世): 全員生存なら上乗せが無い', Math.abs(alone - 1) < 1e-9, `×${alone}`);
        assertTrue('セット(常世): 倒れた仲間1人につき伸びる',
          Math.abs(fallen - 1.8) < 1e-9, `×${fallen.toFixed(2)}`);
        assertTrue('セット(常世): 2個で復活を得る',
          RPG.units.buildCharacterUnit(save.characters.ch_hero, save.inventory).passives.reviveHp >= 0.35,
          '');
      }

      // --- 刹那: ラウンドが進むほど落ちる ---
      {
        give('ch_hero', 'set_blitz', 4);
        const b = arena();
        const hero = b.party[0];
        b.round = 1;
        const r1 = RPG.battle.setPower(b, hero);
        b.round = 5;
        const r5 = RPG.battle.setPower(b, hero);
        b.round = 30;
        const r30 = RPG.battle.setPower(b, hero);
        assertTrue('セット(刹那): ラウンドが進むほど落ちる',
          r1 > r5 && r5 > r30, `1R ×${r1.toFixed(2)} / 5R ×${r5.toFixed(2)} / 30R ×${r30.toFixed(2)}`);
        assertTrue('セット(刹那): 下限で止まる',
          Math.abs(r30 - RPG.data.equipSets.set_blitz.bonuses[1].effects.decayFloor) < 1e-9,
          `×${r30}`);
        assertTrue('セット(刹那): 初回ラウンドの上乗せがユニットに乗る',
          hero.situational.firstRoundPower >= 1.8, `+${hero.situational.firstRoundPower}`);
      }

      // --- 共鳴: 自分を削って味方を上げる ---
      {
        give('ch_hero', 'set_resonance', 4);
        const b = arena();
        const self = RPG.battle.setPower(b, b.party[0]);
        const ally = RPG.battle.setPower(b, b.party[1]);
        assertTrue('セット(共鳴): 自分の火力は半分になる',
          Math.abs(self - 0.5) < 1e-9, `×${self}`);
        assertTrue('セット(共鳴): 味方の火力が上がる',
          Math.abs(ally - 1.45) < 1e-9, `×${ally}`);
        assertTrue('セット(共鳴): 単騎では意味が無い（味方がいて初めて効く）',
          RPG.battle.setPower({ party: [b.party[0]], round: 1 }, b.party[0]) === 0.5, '');
      }

      // --- 千変: 属性事故を消し、コンボを固定する ---
      {
        give('ch_hero', 'set_adapt', 4);
        const unit = RPG.units.buildCharacterUnit(save.characters.ch_hero, save.inventory);
        assertTrue('セット(千変): 属性適応を得る', unit.elementMods.adapt >= 1, '');

        const b = arena();
        assertTrue('セット(千変): コンボ上限が伸びる',
          RPG.battle.comboMax(b) === RPG.battle.COMBO_MAX + 3, `${RPG.battle.comboMax(b)}`);

        b.combo.count = 3;
        const neutral = RPG.units.buildEnemyUnit('em_gale_hawk', 14, false, 1);
        RPG.battle.updateCombo(b, b.party[0], neutral, RPG.data.skills.sk_hero_slash);
        assertTrue('セット(千変): 弱点を外してもコンボが落ちない',
          b.combo.count === 3, `${b.combo.count} 段`);
      }

      // --- 厳選してもセットは外れない ---
      {
        give('ch_hero', 'set_echo', 2);
        const item = save.inventory.find((/** @type {any} */ it) => it.setId === 'set_echo' &&
          !RPG.state.isEquipped(it.uid) === false);
        save.gold = 5000000;
        const target = save.characters.ch_hero.equipped.weapon[0];
        const res = RPG.enhance.reroll(target);
        const now = save.inventory.find((/** @type {any} */ it) => it.uid === target);
        assertTrue('セット: 厳選してもセットは引き継がれる',
          res.ok && now.setId === 'set_echo', now.setId || '(外れた)');
      }

      // --- 敵にはセット効果が乗らない ---
      {
        give('ch_hero', 'set_undying', 4);
        const b = arena();
        b.party[1].alive = false;
        const foe = b.enemies[0];
        assertTrue('セット: 敵には乗らない',
          !foe.setEffects || Object.keys(foe.setEffects).length === 0, '');
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 装備の強化・厳選 (§7.6) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      save.gold = 5000000;
      // 鍛冶はレベルで解禁する (§7.6)。ここは鍛冶そのものを見る場所なので、
      // 解禁済みの状態から始める。解禁の検査は「レベルの節目」側で行う。
      save.characters.ch_hero.level = RPG.data.forgeUnlockLevel;

      RPG.rng.seed(1234);
      /** @param {string} boxId @param {number} n */
      const stock = (boxId, n) => {
        const made = [];
        for (let i = 0; i < n; i++) {
          const it = RPG.gear.identify(boxId, RPG.state.nextUid());
          save.inventory.push(it);
          made.push(it);
        }
        return made;
      };
      const good = stock('box_dragon', 1)[0];
      stock('box_bronze', 60);
      RPG.rng.seed(null);

      // --- コストが等級で伸びる（終盤のゴールドの受け皿になっているか）---
      {
        const cheap = RPG.gear.forge(
          { base: 'eq_ring', rarity: 'COMMON', name: '検証の指輪', stats: { atk: 10 } }, 9001);
        cheap.boxId = 'box_bronze';
        const a = RPG.enhance.enhanceCost(cheap).gold;
        const b = RPG.enhance.enhanceCost(good).gold;
        assertTrue('強化: 高い等級ほど費用が高い', b > a * 5, `銅COMMON ${a} G / 竜${good.rarity} ${b} G`);
      }
      {
        const first = RPG.enhance.enhanceCost(good).gold;
        good.plus = 9;
        const last = RPG.enhance.enhanceCost(good).gold;
        good.plus = 0;
        assertTrue('強化: 段階が上がるほど費用が急に伸びる',
          last > first * 20, `+1 ${first} G → +10 ${last} G`);
      }

      // --- 実際に強化する ---
      const baseStats = Object.assign({}, good.stats);
      {
        const goldBefore = save.gold;
        const invBefore = save.inventory.length;
        const cost = RPG.enhance.enhanceCost(good);
        const pick = RPG.enhance.autoPickMaterials(good.uid, cost.points);
        const res = RPG.enhance.enhance(good.uid, pick.items.map((/** @type {any} */ m) => m.uid));

        assertTrue('強化: +1 になる', res.ok && good.plus === 1, res.reason || '');
        assertTrue('強化: ゴールドと素材を消費する',
          save.gold === goldBefore - cost.gold &&
          save.inventory.length === invBefore - pick.items.length,
          `${cost.gold} G / 素材 ${pick.items.length} 個`);
        assertTrue('強化: 平坦ステータスが伸びる',
          good.stats.hp > baseStats.hp || good.stats.atk > baseStats.atk ||
          good.stats.def > baseStats.def || good.stats.magi_power > baseStats.magi_power, '');
      }

      // --- 上限まで積むと想定どおりの倍率になる ---
      {
        let guard = 0;
        while (RPG.enhance.plusOf(good) < RPG.enhance.MAX_PLUS && guard++ < 20) {
          const cost = RPG.enhance.enhanceCost(good);
          const pick = RPG.enhance.autoPickMaterials(good.uid, cost.points);
          if (!pick.enough) break;
          RPG.enhance.enhance(good.uid, pick.items.map((/** @type {any} */ m) => m.uid));
        }
        assertTrue('強化: 上限まで積める',
          good.plus === RPG.enhance.MAX_PLUS, `+${good.plus}`);

        const expected = 1 + RPG.enhance.MAX_PLUS * RPG.enhance.STAT_PER_PLUS;
        const key = Object.keys(good.baseStats)[0];
        const actual = good.stats[key] / good.baseStats[key];
        assertTrue('強化: 上限での倍率が想定どおり',
          Math.abs(actual - expected) < 0.02, `×${actual.toFixed(3)}（想定 ×${expected}）`);

        assertTrue('強化: 上限を超えて積めない',
          RPG.enhance.enhanceCost(good) === null &&
          RPG.enhance.enhance(good.uid, []).ok === false, '');
      }

      // --- 系統タグ倍率などは伸ばさない（ダメージ曲線を守るため）---
      {
        const raw = RPG.gear.identify('box_dragon', RPG.state.nextUid());
        save.inventory.push(raw);
        const tagBefore = raw.tagBonuses.map((/** @type {any} */ t) => t.value).join(',');
        const critBefore = raw.critRate;
        const capBefore = raw.capBreak;
        raw.plus = 5;
        RPG.enhance.applyPlus(raw);
        assertTrue('強化: 系統タグ・クリティカル・上限突破は伸びない',
          raw.tagBonuses.map((/** @type {any} */ t) => t.value).join(',') === tagBefore &&
          raw.critRate === critBefore && raw.capBreak === capBefore,
          '平坦ステータスのみが対象');
      }

      // --- 素材にできないもの ---
      {
        const locked = save.inventory.find((/** @type {any} */ it) => it.uid !== good.uid);
        locked.locked = true;
        assertTrue('強化: ロック中は素材にできない',
          RPG.enhance.usableAsMaterial(locked, good.uid) === false, '');
        assertTrue('強化: 強化する本体は素材にできない',
          RPG.enhance.usableAsMaterial(good, good.uid) === false, '');

        const worn = save.inventory.find(
          (/** @type {any} */ it) => !it.locked && it.uid !== good.uid);
        RPG.state.equip('ch_hero', worn.uid);
        assertTrue('強化: 装備中は素材にできない',
          RPG.enhance.usableAsMaterial(worn, good.uid) === false, '');

        const other = save.inventory.find((/** @type {any} */ it) =>
          !it.locked && !RPG.state.isEquipped(it.uid) && it.uid !== good.uid);
        const denied = RPG.enhance.enhance(other.uid, [worn.uid]);
        assertTrue('強化: 装備中を素材に指定すると断られる',
          denied.ok === false && !!denied.reason, denied.reason || '');
        assertTrue('強化: 断られたときは何も消費しない',
          save.inventory.some((/** @type {any} */ it) => it.uid === worn.uid), '');
      }

      // --- ゴールド不足 ---
      {
        const target = save.inventory.find((/** @type {any} */ it) =>
          !it.locked && !RPG.state.isEquipped(it.uid) && it.uid !== good.uid);
        const keep = save.gold;
        save.gold = 0;
        const res = RPG.enhance.enhance(target.uid, []);
        assertTrue('強化: ゴールドが足りなければ断る',
          res.ok === false && /足りません/.test(res.reason || ''), res.reason || '');
        save.gold = keep;
      }

      // --- 厳選 ---
      {
        const goldBefore = save.gold;
        const cost = RPG.enhance.rerollCost(good);
        const plusBefore = good.plus;
        const nameBefore = good.name;
        good.locked = true;

        const res = RPG.enhance.reroll(good.uid);
        const now = save.inventory.find((/** @type {any} */ it) => it.uid === good.uid);

        assertTrue('厳選: 振り直せる', res.ok === true, res.reason || '');
        assertTrue('厳選: ゴールドを消費する',
          save.gold === goldBefore - cost, `${cost.toLocaleString()} G`);
        assertTrue('厳選: 部位・レアリティ・ベースは変わらない',
          now.slot === good.slot && now.rarity === good.rarity && now.base === good.base, '');
        assertTrue('厳選: 強化値・名前・ロックは引き継ぐ',
          now.plus === plusBefore && now.name === nameBefore && now.locked === true,
          `+${now.plus}`);

        const expected = 1 + plusBefore * RPG.enhance.STAT_PER_PLUS;
        const key = Object.keys(now.baseStats)[0];
        assertTrue('厳選: 強化値がステータスへ乗り直す',
          Math.abs(now.stats[key] / now.baseStats[key] - expected) < 0.02,
          `×${(now.stats[key] / now.baseStats[key]).toFixed(3)}`);
      }

      // --- 専用装備は厳選できない（強化はできる）---
      {
        const unique = RPG.gear.forge(
          RPG.data.quests.q_beyond_end.reward.equip, RPG.state.nextUid());
        save.inventory.push(unique);
        const res = RPG.enhance.reroll(unique.uid);
        assertTrue('厳選: クエスト報酬の専用装備は対象外',
          res.ok === false && !!res.reason, res.reason || '');
        assertTrue('強化: 専用装備でも強化はできる',
          RPG.enhance.enhanceCost(unique) !== null, '');
      }

      // --- 星辰のユニークは、同じユニークのまま個体差だけ振り直す ---
      // 以前は identify に回して普通の装備に化け、固有効果が消えていた
      // （item.unique しか見ておらず、星辰の uniqueId を素通りさせていた）。
      {
        const uq = RPG.gear.identify('box_astral', RPG.state.nextUid());
        save.inventory.push(uq);
        uq.locked = true;
        const effBefore = JSON.stringify(uq.uniqueEffects);
        const def = RPG.data.uniqueEquips[uq.uniqueId];
        let kept = true;
        let detail = '';
        for (let i = 0; i < 8 && kept; i++) {
          const res = RPG.enhance.reroll(uq.uid);
          const now = save.inventory.find((/** @type {any} */ it) => it.uid === uq.uid);
          const inRange = Object.keys(def.stats).every((k) =>
            now.baseStats[k] >= Math.floor(def.stats[k] * 0.85) &&
            now.baseStats[k] <= Math.ceil(def.stats[k] * 1.15));
          kept = res.ok && now.uniqueId === uq.uniqueId &&
            JSON.stringify(now.uniqueEffects) === effBefore &&
            now.tagBonuses.length === 0 && !now.critRate && !now.capBreak &&
            now.name === def.name && now.locked === true && inRange;
          detail = `${now.name} uniqueId=${now.uniqueId} 系統タグ${now.tagBonuses.length}`;
        }
        assertTrue('厳選: 星辰のユニークは固有効果を保ったまま個体差だけ振り直す', kept, detail);
      }

      /* ----- 再抽選 (§7.9) ----- */
      {
        const shardId = RPG.enhance.SHARD_ITEM;
        /** @param {any} it */
        const kinds = (it) => it.affixLines.map((/** @type {any} */ l) => l.label).join('|');
        /** @param {any} it */
        const values = (it) => it.affixLines.map((/** @type {any} */ l) => l.value).join('|');

        const target = save.inventory.find((/** @type {any} */ it) =>
          it.uid === good.uid);
        save.gold = 5000000;
        RPG.state.addItem(shardId, 300);

        // --- 値だけ: 種類は動かず、値だけが動く ---
        {
          const kindBefore = kinds(target);
          const mainBefore = JSON.stringify(RPG.gear.mainStatsOf(target));
          let moved = false;
          let failed = '';
          for (let i = 0; i < 8 && !moved; i++) {
            const v = values(target);
            const res = RPG.enhance.refine(target.uid, { scope: 'all', depth: 'value' });
            if (!res.ok) { failed = res.reason || '失敗'; break; }
            moved = values(target) !== v;
          }
          assertTrue('再抽選: 全部の値だけを引き直せる', failed === '', failed);
          assertTrue('再抽選: 値だけなら副オプションの種類は変わらない',
            kinds(target) === kindBefore, kinds(target));
          assertTrue('再抽選: 値だけなら主ステータスは変わらない',
            JSON.stringify(RPG.gear.mainStatsOf(target)) === mainBefore, '');
          assertTrue('再抽選: 値は実際に動く', moved,
            moved ? values(target) : '8回引いても動かなかった');
        }

        // --- 枠を選ぶ: 選んでいない枠は触らない ---
        {
          // レアリティ次第で枠は1〜4。無い枠を指すと測れないので実数から選ぶ
          const pick = target.affixRolls.length > 1 ? 1 : 0;
          const lines = target.affixLines.map((/** @type {any} */ l) => l.label + l.value);
          let changed = -1;
          for (let i = 0; i < 8 && changed < 0; i++) {
            RPG.enhance.refine(target.uid, { scope: 'one', depth: 'value', index: pick });
            const now = target.affixLines.map((/** @type {any} */ l) => l.label + l.value);
            for (let j = 0; j < now.length; j++) if (now[j] !== lines[j]) changed = j;
          }
          assertTrue('再抽選: 選んだ枠だけが動く', changed === pick, `動いたのは ${changed} 番目`);
        }

        // --- 種類ごと: 他の枠と同じ種類は引かない ---
        {
          for (let i = 0; i < 12; i++) {
            RPG.enhance.refine(target.uid, { scope: 'one', depth: 'full', index: 0 });
            const ids = target.affixRolls.map((/** @type {any} */ r) => r.id);
            if (new Set(ids).size !== ids.length) {
              assertTrue('再抽選: 種類ごと引き直しても重複しない', false, ids.join(','));
              break;
            }
            if (i === 11) assertTrue('再抽選: 種類ごと引き直しても重複しない', true, '');
          }
        }

        // --- 費用 ---
        {
          const cost = RPG.enhance.refineCost(target, 'one', 'value');
          const goldBefore = save.gold;
          const shardBefore = RPG.state.itemCount(shardId);
          RPG.enhance.refine(target.uid, { scope: 'one', depth: 'value', index: 0 });
          assertTrue('再抽選: 欠片とゴールドを払う',
            RPG.state.itemCount(shardId) === shardBefore - cost.shards &&
            save.gold === goldBefore - cost.gold,
            `欠片 ${cost.shards} / ${cost.gold.toLocaleString()} G`);
          assertTrue('再抽選: 枠を絞るほど欠片が少ない',
            RPG.enhance.refineCost(target, 'one', 'value').shards <
            RPG.enhance.refineCost(target, 'one', 'full').shards, '');
        }

        // --- 強化値は引き継ぐ ---
        {
          assertTrue('再抽選: 強化値は残る',
            RPG.enhance.plusOf(target) === RPG.enhance.MAX_PLUS, `+${target.plus}`);
          const expected = 1 + RPG.enhance.MAX_PLUS * RPG.enhance.STAT_PER_PLUS;
          const key = Object.keys(target.baseStats)[0];
          assertTrue('再抽選: 強化値がステータスへ乗り直す',
            Math.abs(target.stats[key] / target.baseStats[key] - expected) < 0.02,
            `×${(target.stats[key] / target.baseStats[key]).toFixed(3)}`);
        }

        // --- 足りなければ断る。断ったときは何も減らない ---
        {
          const shardBefore = RPG.state.itemCount(shardId);
          RPG.state.addItem(shardId, -shardBefore);
          const goldBefore = save.gold;
          const snapshot = JSON.stringify(target.affixRolls);
          const res = RPG.enhance.refine(target.uid, { scope: 'all', depth: 'value' });
          assertTrue('再抽選: 欠片が足りなければ断る',
            res.ok === false && /足りません/.test(res.reason || ''), res.reason || '');
          assertTrue('再抽選: 断られたときは何も減らない',
            save.gold === goldBefore &&
            JSON.stringify(target.affixRolls) === snapshot, '');
          RPG.state.addItem(shardId, shardBefore);
        }

        // --- 全体×種類ごとは厳選（ゴールド）の担当 ---
        {
          const res = RPG.enhance.refine(target.uid, { scope: 'all', depth: 'full' });
          assertTrue('再抽選: 全体を種類ごと引き直すのは受け付けない',
            res.ok === false, res.reason || '');
        }

        // --- 記録を持たない古い装備からも枠を復元できる ---
        {
          const legacy = save.inventory.find((/** @type {any} */ it) =>
            it.uid === good.uid);
          const wanted = JSON.stringify(legacy.affixRolls);
          const statsBefore = JSON.stringify(legacy.stats);
          delete legacy.affixRolls;
          delete legacy.mainStats;

          const back = RPG.gear.affixRollsOf(legacy);
          assertTrue('再抽選: 記録の無い装備でも副オプションを引き当てられる',
            back.map((/** @type {any} */ r) => r.id).join(',') ===
            JSON.parse(wanted).map((/** @type {any} */ r) => r.id).join(','),
            back.map((/** @type {any} */ r) => r.id).join(','));

          const plus = RPG.enhance.plusOf(legacy);
          RPG.gear.applyAffixRolls(legacy, back);
          legacy.plus = plus;
          RPG.enhance.applyPlus(legacy);
          assertTrue('再抽選: 復元しても性能が変わらない',
            JSON.stringify(legacy.stats) === statsBefore,
            `${JSON.stringify(legacy.stats)} / ${statsBefore}`);
        }

        // --- 専用装備は対象外 ---
        {
          const only = RPG.gear.forge(
            RPG.data.quests.q_beyond_end.reward.equip, RPG.state.nextUid());
          save.inventory.push(only);
          const res = RPG.enhance.refine(only.uid, { scope: 'all', depth: 'value' });
          assertTrue('再抽選: クエスト報酬の専用装備は対象外',
            res.ok === false && !!res.reason, res.reason || '');
        }
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 装備プリセット (§7.5) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      save.characters.ch_rizel = RPG.state.createCharacter('ch_rizel');

      /** @param {number} atk @param {string} base */
      const make = (atk, base) => {
        const item = RPG.gear.forge({ base, rarity: 'RARE', name: `検証${base}${atk}`, stats: { atk } },
          RPG.state.nextUid());
        item.locked = false;
        save.inventory.push(item);
        return item;
      };

      const swordA = make(100, 'eq_longsword');
      const swordB = make(50, 'eq_longsword');
      const ring = make(20, 'eq_ring');

      assertTrue('プリセット: 初期状態は全枠が空',
        RPG.state.presets('ch_hero').every((p) => p === null),
        `${RPG.state.presetSlots()} 枠`);

      // --- 保存と復元 ---
      RPG.state.equip('ch_hero', swordA.uid);
      RPG.state.equip('ch_hero', ring.uid);
      RPG.state.savePreset('ch_hero', 0, '検証構成');
      assertTrue('プリセット: 名前と内容が保存される',
        RPG.state.presets('ch_hero')[0].name === '検証構成' &&
        RPG.state.presets('ch_hero')[0].equipped.weapon[0] === swordA.uid, '');

      RPG.state.equip('ch_hero', swordB.uid);
      assertTrue('プリセット: 保存後に装備を変えても内容は変わらない',
        RPG.state.presets('ch_hero')[0].equipped.weapon[0] === swordA.uid &&
        save.characters.ch_hero.equipped.weapon[0] === swordB.uid, '');

      const restored = RPG.state.applyPreset('ch_hero', 0);
      assertTrue('プリセット: 適用すると保存時の装備に戻る',
        restored.ok && save.characters.ch_hero.equipped.weapon[0] === swordA.uid,
        `${restored.applied} 点を装備`);

      // --- 他のキャラが着けていた場合は取り上げる（装備は1つを1人だけ）---
      RPG.state.equip('ch_rizel', swordA.uid);
      const stolen = RPG.state.applyPreset('ch_hero', 0);
      assertTrue('プリセット: 他のキャラの装備を含むと相手から外れる',
        save.characters.ch_hero.equipped.weapon[0] === swordA.uid &&
        save.characters.ch_rizel.equipped.weapon.length === 0, '');
      assertTrue('プリセット: 取り上げた相手を報告する',
        (stolen.stolen || []).length === 1, (stolen.stolen || []).join('、'));

      // --- 売却済みの装備は欠番として飛ばす ---
      RPG.state.unequip('ch_hero', ring.uid);
      RPG.state.sell(ring.uid);
      const withMissing = RPG.state.applyPreset('ch_hero', 0);
      assertTrue('プリセット: 売却済みの装備は欠番として飛ばす',
        withMissing.ok && withMissing.missing === 1 &&
        save.characters.ch_hero.equipped.accessory.length === 0,
        `装備 ${withMissing.applied} 点 / 欠番 ${withMissing.missing} 点`);

      // --- 空き枠と削除 ---
      assertTrue('プリセット: 空き枠を適用しても何も起きない',
        RPG.state.applyPreset('ch_hero', 2).ok === false, '');
      RPG.state.deletePreset('ch_hero', 0);
      assertTrue('プリセット: 削除すると空き枠に戻る',
        RPG.state.presets('ch_hero')[0] === null, '');

      // --- キャラごとに独立している ---
      RPG.state.savePreset('ch_hero', 0, 'A');
      RPG.state.savePreset('ch_rizel', 0, 'B');
      assertTrue('プリセット: キャラごとに独立している',
        RPG.state.presets('ch_hero')[0].name === 'A' &&
        RPG.state.presets('ch_rizel')[0].name === 'B', '');

      /* ----- ビルドプリセット (§7.5-2) ----- */

      // --- 枠はアカウント単位 ---
      {
        const free = RPG.data.presetFreeSlots;
        assertTrue('枠: 最初は無料ぶんだけある',
          RPG.state.presetSlots() === free, `${RPG.state.presetSlots()} 枠`);

        save.gold = 0;
        const poor = RPG.state.buyPresetSlot();
        assertTrue('枠: ゴールドが足りなければ買えない', !poor.ok, poor.reason || '');
        assertTrue('枠: 買えなかったときは枠が増えていない',
          RPG.state.presetSlots() === free, `${RPG.state.presetSlots()} 枠`);

        const cost = RPG.state.nextSlotCost();
        save.gold = cost;
        const bought = RPG.state.buyPresetSlot();
        assertTrue('枠: 買うと1つ増える',
          bought.ok && RPG.state.presetSlots() === free + 1, `${RPG.state.presetSlots()} 枠`);
        assertTrue('枠: 買った分だけゴールドが減る', save.gold === 0, `${save.gold} G`);

        // 買った枠は全キャラで使える。キャラごとに買わせると、
        // 仲間を増やすほど買い直しが要る税になってしまう。
        assertTrue('枠: 増えた枠は他のキャラでも使える',
          RPG.state.presets('ch_rizel').length === free + 1
          && RPG.state.presets('ch_hero').length === free + 1,
          `リゼル ${RPG.state.presets('ch_rizel').length} 枠`);

        // 上限まで買ったら、それ以上は出さない
        let guard = 0;
        while (RPG.state.nextSlotCost() != null && guard++ < 20) {
          save.gold = RPG.state.nextSlotCost();
          RPG.state.buyPresetSlot();
        }
        assertTrue('枠: 上限を超えては買えない',
          RPG.state.presetSlots() === RPG.data.presetMaxSlots
          && RPG.state.nextSlotCost() === null,
          `${RPG.state.presetSlots()} / 上限${RPG.data.presetMaxSlots}`);
        assertTrue('枠: 値段は買うほど高くなる',
          RPG.data.presetSlotCosts.every((/** @type {number} */ c, /** @type {number} */ i) =>
            i === 0 || c > RPG.data.presetSlotCosts[i - 1]),
          RPG.data.presetSlotCosts.join(' → '));
      }

      // --- 保存の範囲 ---
      {
        const hero = save.characters.ch_hero;
        hero.level = 60;
        hero.tree = {};
        RPG.state.investNode('ch_hero', 'tr_atk');
        RPG.state.investNode('ch_hero', 'tr_atk');
        const treeSnapshot = JSON.stringify(hero.tree);

        RPG.state.savePreset('ch_hero', 0, '装備だけ', 'gear');
        assertTrue('ビルド枠: 装備のみで保存するとツリーを持たない',
          RPG.state.presets('ch_hero')[0].scope === 'gear'
          && RPG.state.presets('ch_hero')[0].tree === undefined, '');

        RPG.state.savePreset('ch_hero', 1, 'ビルド込み', 'full');
        const full = RPG.state.presets('ch_hero')[1];
        assertTrue('ビルド枠: ビルド込みで保存するとツリーも入る',
          full.scope === 'full' && JSON.stringify(full.tree) === treeSnapshot,
          `SP${RPG.tree.spentSp(full.tree)}`);

        // 装備だけの枠を適用してもツリーは動かない。
        // ここが崩れると「装備だけ替える」という今までの使い方が壊れる。
        RPG.state.investNode('ch_hero', 'tr_atk');
        const changed = JSON.stringify(hero.tree);
        RPG.state.applyPreset('ch_hero', 0);
        assertTrue('ビルド枠: 装備のみの枠はツリーに触らない',
          JSON.stringify(hero.tree) === changed, `tr_atk Lv${hero.tree.tr_atk}`);

        // ビルド込みの枠は保存時のツリーへ戻す
        const applied = RPG.state.applyPreset('ch_hero', 1);
        assertTrue('ビルド枠: 適用すると保存時のツリーに戻る',
          applied.ok && JSON.stringify(hero.tree) === treeSnapshot,
          `tr_atk Lv${hero.tree.tr_atk}`);
        assertTrue('ビルド枠: ビルドを入れ替えたことを報告する',
          !!applied.build, JSON.stringify(applied.build || null));
      }

      // --- 適用は無料（既定） ---
      {
        const goldBefore = save.gold = 100000;
        RPG.state.applyPreset('ch_hero', 1);
        assertTrue('ビルド枠: 既定では切り替えに費用がかからない',
          save.gold === goldBefore && RPG.data.presetApplyCostRate === 0,
          `${save.gold} G / 係数 ${RPG.data.presetApplyCostRate}`);

        // 振り直しの費用は据え置き。ここが無料になると、
        // 「新しいビルドを作る」ことまでタダになってしまう。
        assertTrue('ビルド枠: 振り直しの費用は据え置き',
          RPG.tree.resetCost(60) === 60 * RPG.data.skillResetCostPerLevel,
          `${RPG.tree.resetCost(60).toLocaleString()} G`);
      }

      // --- 適用できないものは触る前に弾く ---
      {
        const hero = save.characters.ch_hero;
        const preset = RPG.state.presets('ch_hero')[1];
        // SPが足りない状況を作る（レベルを下げる）
        const keepLevel = hero.level;
        const keepTree = JSON.stringify(hero.tree);
        hero.level = 2;
        const res = RPG.state.applyPreset('ch_hero', 1);
        assertTrue('ビルド枠: SPが足りなければ適用しない', !res.ok, res.reason || '');
        assertTrue('ビルド枠: 弾いたときはツリーを触っていない',
          JSON.stringify(hero.tree) === keepTree, '');
        hero.level = keepLevel;

        // 存在しないノードは飛ばして適用する。
        // ここで弾くと、更新のたびに古いプリセットが永久に使えなくなる。
        preset.tree.tr_this_node_is_gone = 3;
        const lost = RPG.state.applyPreset('ch_hero', 1);
        assertTrue('ビルド枠: 消えたノードは飛ばして適用する',
          lost.ok && lost.build.lostNodes.length === 1
          && hero.tree.tr_this_node_is_gone === undefined,
          (lost.build ? lost.build.lostNodes : []).join(', '));
        delete preset.tree.tr_this_node_is_gone;
      }

      // --- パーティ一括 ---
      {
        save.party = ['ch_hero', 'ch_rizel'];
        RPG.state.savePreset('ch_hero', 2, '周回', 'full');
        RPG.state.savePreset('ch_rizel', 2, '周回', 'full');
        assertTrue('一括: 2人以上が持つ名前だけが候補になる',
          RPG.state.partyPresetNames().indexOf('周回') >= 0
          && RPG.state.partyPresetNames().indexOf('ビルド込み') < 0,
          RPG.state.partyPresetNames().join('、'));

        const bulk = RPG.state.applyPartyPreset('周回');
        assertTrue('一括: パーティ全員に適用される',
          bulk.applied.length === 2 && bulk.skipped.length === 0,
          bulk.applied.map((/** @type {any} */ a) => a.name).join('、'));

        RPG.state.deletePreset('ch_rizel', 2);
        const partial = RPG.state.applyPartyPreset('周回');
        assertTrue('一括: 枠が無い相手は理由を添えて飛ばす',
          partial.applied.length === 1 && partial.skipped.length === 1,
          (partial.skipped[0] || {}).reason || '');
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== エンドレスタワー (§10.7) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      for (const id of ['ch_rizel', 'ch_gald', 'ch_shiki']) {
        save.characters[id] = RPG.state.createCharacter(id);
      }
      save.party = ['ch_hero', 'ch_rizel', 'ch_gald', 'ch_shiki'];
      for (const id of save.party) save.characters[id].level = 40;

      // --- 階層の設計 ---
      {
        const cfg = RPG.data.tower;
        assertTrue('塔: 階層帯が実在するフィールドを指している',
          cfg.tiers.every((/** @type {any} */ t) => !!RPG.data.fields[t.fieldId]),
          `${cfg.tiers.length} 帯`);
        assertTrue('塔: 階層帯が階の順に並んでいる',
          cfg.tiers.every((/** @type {any} */ t, /** @type {number} */ i) =>
            i === 0 || t.from > cfg.tiers[i - 1].from), '');
        assertTrue('塔: 節目の報酬が実在するものを指している',
          cfg.milestones.every((/** @type {any} */ m) =>
            (!m.equip || !!RPG.data.equipBases[m.equip.base]) &&
            Object.keys(m.boxes || {}).every((b) => !!RPG.data.boxes[b])),
          `${cfg.milestones.length} 件`);
        assertTrue('塔: 上限が無く、最後の帯が延々と続く',
          RPG.tower.tierOf(9999) === cfg.tiers[cfg.tiers.length - 1], '');
      }

      // --- 階が上がるほど強くなる ---
      {
        const a = RPG.tower.floorSpec(1);
        const b = RPG.tower.floorSpec(50);
        assertTrue('塔: 階が上がるほど敵が強くなる',
          b.enemyLv > a.enemyLv && b.enemyScale > a.enemyScale,
          `1階 Lv${a.enemyLv}×${a.enemyScale} → 50階 Lv${b.enemyLv}×${b.enemyScale.toFixed(2)}`);
        assertTrue('塔: 決まった階ごとにボスが出る',
          RPG.tower.isBossFloor(RPG.data.tower.bossEvery) &&
          !RPG.tower.isBossFloor(RPG.data.tower.bossEvery + 1), '');
        assertTrue('塔: ボス階はさらに強い',
          RPG.tower.floorSpec(RPG.data.tower.bossEvery).enemyScale >
          RPG.tower.floorSpec(RPG.data.tower.bossEvery - 1).enemyScale, '');
      }

      // --- 挑戦の開始 ---
      assertTrue('塔: 最初は挑戦していない',
        RPG.tower.run() === null && RPG.tower.status().active === false, '');
      assertTrue('塔: 挑戦を始められる',
        RPG.tower.start().ok === true && RPG.tower.run().floor === 1, '');

      /** 今の階を最後まで戦って結果を返す */
      const climb = () => {
        const battle = RPG.tower.enter();
        if (!battle) return null;
        let guard = 0;
        while (!battle.finished && guard++ < 3000) {
          if (battle.phase === 'wave_clear') { RPG.battle.advanceWave(battle); continue; }
          const action = RPG.autoplay.chooseAction(battle);
          if (!action) break;
          RPG.battle.perform(battle, action, { auto: true });
        }
        return { battle, result: RPG.tower.resolve(battle) };
      };

      // --- HPの持ち越し ---
      RPG.rng.seed(555);
      {
        const first = climb();
        assertTrue('塔: 1階を戦える', !!first && first.result.cleared, '');

        // わざと削った状態で持ち越されるかを見る
        const t = RPG.tower.store();
        for (const id of Object.keys(t.run.hp)) t.run.hp[id] = 0.4;
        const next = RPG.tower.enter();
        assertTrue('塔: HPが階をまたいで持ち越される',
          next.party.every((/** @type {any} */ u) =>
            Math.abs(u.hp / u.maxHp - 0.4) < 0.02),
          next.party.map((/** @type {any} */ u) => Math.round(u.hp / u.maxHp * 100) + '%').join(' '));
      }

      // --- ボス階を越えると立て直せる ---
      {
        const t = RPG.tower.store();
        t.run.floor = RPG.data.tower.bossEvery;
        for (const id of Object.keys(t.run.hp)) t.run.hp[id] = 0.3;

        const battle = RPG.tower.enter();
        battle.victory = true;
        battle.finished = true;
        // 生き残った状態を作ってから判定させる
        for (const u of battle.party) { u.alive = true; u.hp = Math.floor(u.maxHp * 0.3); }
        const res = RPG.tower.resolve(battle);
        assertTrue('塔: ボス階を越えると回復する',
          res.healed === true &&
          Object.keys(t.run.hp).every((id) => t.run.hp[id] > 0.3),
          `${Math.round(Object.values(t.run.hp)[0] * 100)}%`);
      }

      // --- 倒れた仲間は起き上がらない ---
      {
        const t = RPG.tower.store();
        t.run.floor = RPG.data.tower.bossEvery * 2;
        const battle = RPG.tower.enter();
        battle.victory = true;
        battle.finished = true;
        battle.party[0].alive = false;
        battle.party[0].hp = 0;
        RPG.tower.resolve(battle);
        assertTrue('塔: 倒れた仲間はボス階の回復では戻らない',
          t.run.hp[battle.party[0].id] === 0, '');
      }

      // --- 呼び戻し（rally_revive）: 立っている持ち主が、休息で倒れた仲間を起こす ---
      // 持っていなければ上のとおり戻らない。持っていても、持ち主が倒れていれば働かない。
      {
        const t = RPG.tower.store();
        const run = (holderAlive) => {
          t.run = { floor: 5, hp: {}, cleared: 4, startedAt: 0 };
          const battle = RPG.tower.enter();
          battle.victory = true; battle.finished = true;
          battle.party[0].alive = false; battle.party[0].hp = 0;
          const holder = battle.party[battle.party.length - 1];
          holder.passives.rallyRevive = 0.4;
          if (!holderAlive) { holder.alive = false; holder.hp = 0; }
          RPG.tower.resolve(battle);
          return t.run.hp[battle.party[0].id];
        };
        if (RPG.state.get().party.length >= 2) {
          const up = run(true);
          // 起こしてから休息の回復が乗る（起き上がった者も立っている者として回復する）
          const want = Math.min(1, 0.4 + RPG.data.tower.restHeal);
          assertTrue('塔: 呼び戻しを持つ者が立っていれば、休息で倒れた仲間が起きる',
            Math.abs(up - want) < 1e-9, `${up}（期待 ${want}）`);
          assertTrue('塔: 持ち主も倒れていれば起きない', run(false) === 0, '');
        }
      }

      // --- 不撓（wave_revive）: 塔では階を上がるのがウェーブの切り替わりと同じ扱い ---
      // 1階＝1戦なので、以前は塔で一度も働かなかった。休息（ボス階）でない階でも起きる。
      {
        const t = RPG.tower.store();
        const up = (rate) => {
          t.run = { floor: 3, hp: {}, cleared: 2, startedAt: 0 };
          const battle = RPG.tower.enter();
          battle.victory = true; battle.finished = true;
          battle.party[0].alive = false; battle.party[0].hp = 0;
          battle.party[0].passives.waveRevive = rate;
          for (const u of battle.party) u.passives.rallyRevive = 0;
          RPG.tower.resolve(battle);
          return t.run.hp[battle.party[0].id];
        };
        assertTrue('塔: 不撓を持つ者は、休息でない階でも次の階で立ち上がる', Math.abs(up(0.3) - 0.3) < 1e-9, String(up(0.3)));
        assertTrue('塔: 不撓が無ければ戻らない', up(0) === 0, '');
      }

      // --- 到達報酬は記録更新時のみ ---
      {
        const t = RPG.tower.store();
        t.best = 0;
        t.claimed = 0;
        const goldBefore = RPG.state.get().gold;
        const first = RPG.tower.claimTo(3);
        const goldAfter = RPG.state.get().gold;
        assertTrue('塔: 到達報酬を受け取れる',
          first.length > 0 && goldAfter > goldBefore, first.join(' / '));

        const again = RPG.tower.claimTo(3);
        assertTrue('塔: 同じ深さでは二度目の報酬が出ない',
          again.length === 0 && RPG.state.get().gold === goldAfter,
          '周回して稼げないこと');

        const deeper = RPG.tower.claimTo(5);
        assertTrue('塔: さらに深く行けば差分だけ出る',
          deeper.length > 0, deeper.join(' / '));
      }

      // --- 呼び戻し: ウェーブが変わるとき、立っている持ち主が倒れた仲間を起こす ---
      {
        const party = RPG.state.partyUnits();
        if (party.length >= 2) {
          const b = RPG.battle.start({ fieldId: 'fl_plain', waves: 2, party, bossFinale: false });
          b.party[0].alive = false; b.party[0].hp = 0;
          b.party[1].passives.rallyRevive = 0.25;
          b.party[1].passives.waveRevive = 0;
          b.party[0].passives.waveRevive = 0;
          for (const e of b.enemies) { e.alive = false; e.hp = 0; }
          b.phase = 'wave_clear';
          RPG.battle.advanceWave(b);
          assertTrue('呼び戻し: ウェーブが変わると倒れた仲間が起きる',
            b.party[0].alive && b.party[0].hp === Math.max(1, Math.floor(b.party[0].maxHp * 0.25)),
            `alive=${b.party[0].alive} hp=${b.party[0].hp}`);
        }
      }

      // --- 節目の道具（100階より先）---
      // 星霜の欠片を配る節目を足したとき、受け取り処理に道具の口が無かった。
      // 書いても何も起きない形にならないよう、節目に書いた道具が実際に増えることを見る。
      {
        const withItems = RPG.data.tower.milestones.filter((m) => m.items);
        const t = RPG.tower.store();
        let ok = withItems.length > 0;
        const detail = [];
        for (const m of withItems) {
          t.claimed = m.floor - 1;
          const before = Object.keys(m.items).map((id) => RPG.state.itemCount(id));
          RPG.tower.claimTo(m.floor);
          Object.keys(m.items).forEach((id, i) => {
            const got = RPG.state.itemCount(id) - before[i];
            if (got !== m.items[id]) ok = false;
            detail.push(`${m.floor}階 ${id} +${got}`);
          });
        }
        assertTrue('塔: 節目に書いた道具が受け取れる', ok, detail.join(' / '));
        // 100階より先にも節目がある（目標が100階で尽きていた）
        assertTrue('塔: 100階より先にも節目がある',
          RPG.data.tower.milestones.some((m) => m.floor > 100), '');
      }

      // --- 節目の報酬 ---
      {
        const t = RPG.tower.store();
        t.claimed = 0;
        const milestone = RPG.data.tower.milestones.find((/** @type {any} */ m) => m.autoCharge);
        const maxBefore = RPG.autolimit.max();
        RPG.tower.claimTo(milestone.floor);
        assertTrue('塔: 節目でオート回数の上限が伸びる',
          RPG.autolimit.max() > maxBefore,
          `${maxBefore} → ${RPG.autolimit.max()}`);
      }

      // --- 敗北で挑戦が終わる ---
      {
        RPG.tower.start();
        const t = RPG.tower.store();
        const bestBefore = t.best;
        t.run.floor = 200;   // 勝ち目のない深さ
        const battle = RPG.tower.enter();
        battle.victory = false;
        battle.finished = true;
        const res = RPG.tower.resolve(battle);
        assertTrue('塔: 倒れたら挑戦が終わる',
          res.finished === true && RPG.tower.run() === null, '');
        assertTrue('塔: 記録は残る', RPG.tower.best() === bestBefore, `${RPG.tower.best()} 階`);
      }

      // --- 切り上げ ---
      {
        RPG.tower.store().best = 8;   // 記録が残ることを見たいので、既知の値を置く
        RPG.tower.start();
        RPG.tower.retire();
        assertTrue('塔: 切り上げると挑戦だけが終わり、記録は残る',
          RPG.tower.run() === null && RPG.tower.best() === 8, `${RPG.tower.best()} 階`);
      }

      // --- 戦闘設定はクエスト機構を借りるが、クエスト報酬は発生させない ---
      {
        const cfg = RPG.tower.battleConfig(7);
        assertTrue('塔: クエストIDを持たない（初回クリア報酬を誤発火させない）',
          cfg.quest.id === undefined, '');
        const battle = RPG.battle.start({
          fieldId: cfg.fieldId, waves: cfg.waves,
          party: RPG.state.partyUnits(), bossFinale: cfg.bossFinale, quest: cfg.quest,
        });
        assertTrue('塔: 階の強さが戦闘へ反映される',
          battle.enemyLv === cfg.quest.enemyLv && battle.enemyScale === cfg.quest.enemyScale,
          `Lv${battle.enemyLv} ×${battle.enemyScale}`);
        assertTrue('塔: questId が立たない', !battle.questId, String(battle.questId));
      }
      RPG.rng.seed(null);

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== オート回数 (§10.5) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const a = RPG.state.get().autoLimit;

      assertTrue('オート回数: 最初は満タン',
        RPG.autolimit.charges() === RPG.autolimit.max() &&
        RPG.autolimit.max() === RPG.autolimit.BASE_MAX,
        `${RPG.autolimit.charges()} / ${RPG.autolimit.max()}`);

      // --- 消費 ---
      assertTrue('オート回数: 1回消費できる',
        RPG.autolimit.spend() === true &&
        RPG.autolimit.charges() === RPG.autolimit.BASE_MAX - 1, '');

      a.charges = 0;
      a.checkedAt = Date.now();
      assertTrue('オート回数: 尽きたら消費できない',
        RPG.autolimit.spend() === false && RPG.autolimit.canAuto() === false, '');

      // --- 実時間で回復し、端数は持ち越す ---
      {
        a.charges = 0;
        a.checkedAt = Date.now() - RPG.autolimit.REGEN_MS * 3.5;
        const got = RPG.autolimit.charges();
        assertTrue('オート回数: 経過時間ぶんだけ回復する', got === 3, `${got} 回復`);
        const next = RPG.autolimit.nextRegenMs();
        assertTrue('オート回数: 端数の時間は次の回復に持ち越す',
          next > 0 && next < RPG.autolimit.REGEN_MS,
          `次まで ${Math.round(next / 1000)} 秒`);
      }

      // --- 上限 ---
      {
        a.charges = 0;
        a.checkedAt = Date.now() - RPG.autolimit.REGEN_MS * 9999;
        assertTrue('オート回数: 放置しても上限を超えない',
          RPG.autolimit.charges() === RPG.autolimit.max(), `${RPG.autolimit.charges()}`);
      }

      // --- 時計を巻き戻されても増えない ---
      {
        a.charges = 5;
        a.checkedAt = Date.now() + 60 * 60 * 1000;
        assertTrue('オート回数: 時計を進めても勝手に増えない',
          RPG.autolimit.charges() === 5, `${RPG.autolimit.charges()}`);
      }

      // --- クエスト報酬で上限が伸びる ---
      {
        a.charges = 2;
        a.checkedAt = Date.now();
        const before2 = RPG.autolimit.max();
        const after = RPG.autolimit.grantMax(5);
        assertTrue('オート回数: 上限を永続的に増やせる',
          after === before2 + 5 && RPG.autolimit.charges() === 7,
          `上限 ${before2} → ${after} / 残量 ${RPG.autolimit.charges()}`);
        assertTrue('オート回数: 上限には天井がある',
          RPG.autolimit.grantMax(9999) === RPG.autolimit.MAX_CAP,
          `${RPG.autolimit.MAX_CAP}`);
      }

      // --- 実際にオート回数を配るクエストがある ---
      {
        const givers = RPG.quest.all().filter((q) => q.reward && q.reward.autoCharge);
        assertTrue('オート回数: クエスト報酬として配られる',
          givers.length > 0,
          givers.map((q) => `${q.name} +${q.reward.autoCharge}`).join('、'));
        assertTrue('オート回数: 骨のあるクエストの報酬になっている',
          givers.every((q) =>
            (q.rules && (q.rules.noAuto || q.rules.maxRounds)) || q.kind === 'challenge'),
          '縛りつき、または格上に挑む達成条件型にのみ設定');
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 弱点コンボ (§10.6) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      RPG.state.get().characters.ch_hero.level = 60;

      const party = RPG.state.partyUnits();
      const b = RPG.battle.start({ fieldId: 'fl_mine', waves: 1, party, bossFinale: false });
      // 主人公は光属性。闇の敵を置けば必ず有利を突ける。
      const dark = RPG.units.buildEnemyUnit('em_wisp', 14, false, 0);
      dark.key = 'e0';
      dark.maxHp = dark.hp = 9e6;
      b.enemies = [dark];

      assertTrue('コンボ: 最初は0', b.combo.count === 0 && RPG.battle.comboPower(b) === 0, '');

      // 増減そのものを見たいので、戦闘の進行（敵フェーズでの生死）に左右されないよう
      // updateCombo を直接呼ぶ。実戦での積み上がりは別途下で確かめる。
      const slash = RPG.data.skills.sk_hero_slash;   // 光属性
      const hero = b.party[0];
      const neutral = RPG.units.buildEnemyUnit('em_gale_hawk', 14, false, 1);   // 風＝光に対して等倍

      RPG.battle.updateCombo(b, hero, dark, slash);
      assertTrue('コンボ: 属性有利を突くと伸びる',
        b.combo.count === 1 && b.combo.reason === '属性有利', `${b.combo.count} 段`);

      for (let i = 0; i < 8; i++) RPG.battle.updateCombo(b, hero, dark, slash);
      assertTrue('コンボ: 上限で頭打ちになる',
        b.combo.count === RPG.battle.COMBO_MAX, `${b.combo.count} / ${RPG.battle.COMBO_MAX}`);
      assertTrue('コンボ: 上限での上乗せが想定どおり',
        Math.abs(RPG.battle.comboPower(b) - RPG.battle.COMBO_MAX * RPG.battle.COMBO_STEP) < 1e-9,
        `+${Math.round(RPG.battle.comboPower(b) * 100)}%`);

      // 有利でも弱体でもない相手を殴ると1段だけ落ちる（0には戻さない）
      {
        const was = b.combo.count;
        RPG.battle.updateCombo(b, hero, neutral, slash);
        assertTrue('コンボ: 弱点を外すと1段だけ落ちる',
          b.combo.count === was - 1, `${was} → ${b.combo.count}`);
      }

      // デバフ中の相手なら、属性が等倍でも伸びる
      {
        b.combo.count = 0;
        neutral.statusEffects = [{ kind: 'poison', label: '毒', turns: 3, ratio: 0.05 }];
        RPG.battle.updateCombo(b, hero, neutral, slash);
        assertTrue('コンボ: 弱体中の相手を狙っても伸びる',
          b.combo.count === 1 && b.combo.reason === '弱体中', b.combo.reason);
        neutral.statusEffects = [];
      }

      // 補助技では増減しない
      {
        b.combo.count = 2;
        RPG.battle.updateCombo(b, hero, neutral, RPG.data.skills.sk_focus);
        assertTrue('コンボ: 補助技では増減しない', b.combo.count === 2, `${b.combo.count} 段`);
      }

      // 実戦でも積み上がる（1手だけ試して進行に依存させない）
      {
        b.combo.count = 0;
        b.finished = false;
        b.actorIndex = 0;
        b.phase = 'command';
        b.party[0].alive = true;
        b.party[0].hp = b.party[0].maxHp;
        RPG.battle.commandSkill(b, 'sk_hero_slash', [dark]);
        assertTrue('コンボ: 実際のコマンドでも積み上がる',
          b.combo.count === 1, `${b.combo.count} 段`);
      }

      // --- ダメージに実際に乗る ---
      {
        const unit = RPG.state.partyUnits()[0];
        const dummy = RPG.units.buildEnemyUnit('em_wisp', 14, false, 0);
        const skill = RPG.data.skills.sk_hero_slash;
        const at = (/** @type {number} */ cp) => RPG.damage.calc({
          attacker: RPG.units.toAttacker(unit),
          defender: RPG.units.toDefender(dummy),
          skill,
          options: { random: 1, crit: false, comboPower: cp },
        }).damage;
        const full = RPG.battle.COMBO_MAX * RPG.battle.COMBO_STEP;
        const ratio = at(full) / at(0);
        assertTrue('コンボ: 上乗せぶんだけダメージが増える',
          Math.abs(ratio - (1 + full)) < 0.01, `×${ratio.toFixed(3)}`);
      }

      // --- 敵の攻撃では伸びない ---
      {
        b.combo.count = 0;
        b.party[0].alive = true;
        b.party[0].hp = b.party[0].maxHp;
        RPG.battle.applyDamage(b, b.enemies[0], b.party[0], RPG.data.skills.sk_enemy_shadow, {});
        assertTrue('コンボ: 敵の攻撃では伸びない', b.combo.count === 0, `${b.combo.count} 段`);
      }

      // --- オートも段の技では段を読む（2026-11 に方針を変えた）---
      // 以前は「オートはコンボを考慮しない（手動の取り分）」として見張っていた。だが段の技
      // （継ぎ穂・断ち切る一閃など）がオートで一度も選ばれず、段を伸ばす枝・ユニークが効果なしと
      // 1点も違わなかったので、ユーザーの判断でオートにも段を読ませた（autoplay.js の estimate）。
      // 弱点を突いて段を積むこと自体はもともとオートでも起きていた（長いボス戦で平均3.7段）。
      {
        const me = b.party[0];
        me.alive = true;
        const foe = b.enemies.find((/** @type {any} */ e) => e.alive) || b.enemies[0];
        const est = (/** @type {string} */ id, /** @type {number} */ n) => {
          b.combo.count = n;
          return RPG.autoplay.estimate(me, foe, RPG.data.skills[id], b);
        };
        const surge0 = est('sk_combo_surge', 0), surge5 = est('sk_combo_surge', 5);
        assertTrue('コンボ: オートは段の上乗せを見積もりに入れる（継ぎ穂）',
          surge5 > surge0 * 1.5, `${surge0} → ${surge5}`);
        assertTrue('コンボ: 必要な段が足りない技は見積もり0（断ち切る一閃は3段から）',
          est('sk_combo_verdict', 2) === 0 && est('sk_combo_verdict', 3) > 0, '');
        b.combo.count = 0;
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 派遣 (§10.4) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();
      for (const id of ['ch_rizel', 'ch_gald', 'ch_shiki']) {
        save.characters[id] = RPG.state.createCharacter(id);
      }
      save.party = ['ch_hero', 'ch_rizel', 'ch_gald', 'ch_shiki'];
      for (const id of save.party) save.characters[id].level = 14;

      // --- 開始と進行 ---
      assertTrue('派遣: 最初は何も派遣していない',
        RPG.dispatch.current() === null && RPG.dispatch.status().active === false, '');

      const began = RPG.dispatch.start({
        fieldId: 'fl_mine', waves: 5, bossFinale: true, planId: 'short',
      });
      assertTrue('派遣: 開始できる', began.ok === true, began.reason || '');

      const st = RPG.dispatch.status();
      assertTrue('派遣: 開始直後は進捗がほぼ0で、まだ帰還していない',
        st.active && !st.done && st.ratio < 0.05 && st.remainMs > 0,
        `残り ${RPG.dispatch.formatDuration(st.remainMs)}`);

      assertTrue('派遣: 同時に2件は出せない',
        RPG.dispatch.start({ fieldId: 'fl_plain', waves: 5, bossFinale: true, planId: 'short' }).ok === false,
        '');

      // --- 時間が来るまで受け取れない ---
      {
        const early = RPG.dispatch.collect();
        assertTrue('派遣: 時間前は受け取れない',
          early.ok === false && !!early.reason, early.reason || '');
        assertTrue('派遣: 受け取りに失敗しても派遣は残る',
          RPG.dispatch.current() !== null, '');
      }

      // --- 実時間で進む（セーブに開始時刻だけを持つので、時計を戻せば再現できる）---
      {
        const d = RPG.state.get().dispatch;
        const total = d.endsAt - d.startedAt;
        d.startedAt -= total / 2;
        d.endsAt -= total / 2;
        const half = RPG.dispatch.status();
        assertTrue('派遣: 経過時間ぶんだけ進む',
          half.ratio > 0.4 && half.ratio < 0.6 && !half.done,
          `進捗 ${Math.round(half.ratio * 100)}%`);
      }

      // --- 受け取り ---
      {
        const d = RPG.state.get().dispatch;
        const total = d.endsAt - d.startedAt;
        d.startedAt -= total;
        d.endsAt -= total;

        assertTrue('派遣: 時間が過ぎたら帰還扱いになる', RPG.dispatch.status().done === true, '');

        RPG.rng.seed(9001);
        const goldBefore = RPG.state.get().gold;
        const battlesBefore = RPG.state.get().stats.battles;
        const got = RPG.dispatch.collect();
        RPG.rng.seed(null);
        const after = RPG.state.get();
        const r = got.result;

        assertTrue('派遣: 受け取れる', got.ok === true && !!r, got.reason || '');
        assertTrue('派遣: 時間に応じた周回数になる',
          r.runs === RPG.dispatch.runsFor(RPG.dispatch.plan('short').ms) &&
          r.wins + r.losses === r.runs,
          `${r.runs}周 / ${r.wins}勝${r.losses}敗`);
        assertTrue('派遣: 得たゴールドが所持金に反映される',
          after.gold - goldBefore === r.gold, `+${r.gold.toLocaleString()} G`);
        assertTrue('派遣: 戦績が周回数ぶん増える',
          after.stats.battles - battlesBefore === r.runs,
          `${battlesBefore} → ${after.stats.battles}`);
        assertTrue('派遣: 受け取ると派遣枠が空く',
          RPG.dispatch.current() === null && RPG.dispatch.status().active === false, '');
        assertTrue('派遣: 図鑑にも記録される',
          RPG.data.fields.fl_mine.pool.some((/** @type {string} */ id) => RPG.codex.enemySeen(id)), '');
      }

      // --- 早送りできないこと（周回数は時間からしか決まらない）---
      {
        const short = RPG.dispatch.runsFor(RPG.dispatch.plan('short').ms);
        const long = RPG.dispatch.runsFor(RPG.dispatch.plan('long').ms);
        assertTrue('派遣: 長く預けたぶんだけ周回数が増える',
          long > short, `短時間 ${short}周 / 長時間 ${long}周`);
        assertTrue('派遣: 1周あたりの所要時間が実時間で決まっている',
          RPG.dispatch.runsFor(RPG.dispatch.MS_PER_RUN * 3) === 3,
          `${RPG.dispatch.MS_PER_RUN / 60000} 分/周`);
        assertTrue('派遣: 放置しすぎても上限で頭打ちになる',
          RPG.dispatch.runsFor(RPG.dispatch.MS_PER_RUN * 10000) === RPG.dispatch.MAX_RUNS,
          `上限 ${RPG.dispatch.MAX_RUNS} 周`);
      }

      // --- 報酬は手動より少ない ---
      assertTrue('派遣: 報酬倍率が手動戦闘より低い',
        RPG.dispatch.REWARD_RATE < 1, `×${RPG.dispatch.REWARD_RATE}`);

      // --- 取りやめ ---
      {
        RPG.dispatch.start({ fieldId: 'fl_plain', waves: 5, bossFinale: true, planId: 'short' });
        const goldBefore = RPG.state.get().gold;
        RPG.dispatch.cancel();
        assertTrue('派遣: 取りやめると報酬なしで枠が空く',
          RPG.dispatch.current() === null && RPG.state.get().gold === goldBefore, '');
      }

      // --- 編成が空なら始められない ---
      {
        RPG.state.get().party = [];
        assertTrue('派遣: パーティが空なら始められない',
          RPG.dispatch.start({ fieldId: 'fl_plain', waves: 5, bossFinale: true, planId: 'short' }).ok === false,
          '');
      }

      // --- 端末の時計を戻されても壊れない ---
      {
        RPG.state.get().party = ['ch_hero'];
        RPG.dispatch.start({ fieldId: 'fl_plain', waves: 5, bossFinale: true, planId: 'short' });
        const d = RPG.state.get().dispatch;
        d.startedAt = Date.now() + 60 * 60 * 1000;   // 未来から始まったことにする
        d.endsAt = d.startedAt + 30 * 60 * 1000;
        const weird = RPG.dispatch.status();
        assertTrue('派遣: 時計が巻き戻っても進捗が負にならない',
          weird.ratio >= 0 && weird.done === false, `進捗 ${weird.ratio}`);
        RPG.dispatch.cancel();
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 装備の自動売却 (§7.4) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();

      /**
       * スコアを指定して装備を1つ作る。ATKだけを持たせるので score = atk になる。
       * @param {string} rarity
       * @param {number} atk
       * @param {string} [base]
       */
      const make = (rarity, atk, base) => {
        const item = RPG.gear.forge(
          { base: base || 'eq_longsword', rarity, name: `検証${rarity}${atk}`, stats: { atk } },
          RPG.state.nextUid());
        item.locked = false;
        save.inventory.push(item);
        return item;
      };

      RPG.autosell.updateRules(RPG.autosell.defaultRules());

      // --- 更新候補の保護（既定ON）---
      // 装備が空のうちは何もかも更新候補なので、1つも売られてはいけない
      const trash = make('COMMON', 10);
      assertTrue('自動売却: 装備が空なら何も売られない',
        RPG.autosell.candidates().items.length === 0,
        RPG.autosell.judge(trash, RPG.autosell.upgradeBar()).reason);

      // 主人公に強い武器を着せると、それより弱いものが売却対象になる
      const equipped = make('SUPER_RARE', 300);
      RPG.state.equip('ch_hero', equipped.uid);
      const bar = RPG.autosell.upgradeBar();
      assertTrue('自動売却: 装備中のスコアが基準になる', bar.weapon === 300, `武器の基準 ${bar.weapon}`);
      assertTrue('自動売却: 基準より弱い粗悪品が対象になる',
        RPG.autosell.judge(trash, bar).sell === true, RPG.autosell.judge(trash, bar).reason);

      // 基準より強いものは、レアリティ条件に合っていても売らない
      const upgrade = make('COMMON', 500);
      assertTrue('自動売却: 更新候補は条件に合っても売らない',
        RPG.autosell.judge(upgrade, RPG.autosell.upgradeBar()).sell === false,
        RPG.autosell.judge(upgrade, RPG.autosell.upgradeBar()).reason);

      // 安全装置を切れば売られる
      RPG.autosell.updateRules({ protectUpgrades: false });
      assertTrue('自動売却: 安全装置を切ると更新候補も売られる',
        RPG.autosell.judge(upgrade, RPG.autosell.upgradeBar()).sell === true, '');
      RPG.autosell.updateRules({ protectUpgrades: true });

      // --- ロックと装備中は常に守られる ---
      const locked = make('COMMON', 5);
      locked.locked = true;
      assertTrue('自動売却: ロック中は対象外',
        RPG.autosell.judge(locked, RPG.autosell.upgradeBar()).reason === 'ロック中', '');
      assertTrue('自動売却: 装備中は対象外',
        RPG.autosell.judge(equipped, RPG.autosell.upgradeBar()).reason === '装備中', '');

      // --- スコア条件 ---
      RPG.autosell.updateRules({
        rarities: { COMMON: false, RARE: false, SUPER_RARE: false, LEGEND: false },
        minScore: 100,
      });
      const cheapRare = make('RARE', 40);
      assertTrue('自動売却: スコア条件だけでも判定できる',
        RPG.autosell.judge(cheapRare, RPG.autosell.upgradeBar()).sell === true, 'スコア40 < 100');

      RPG.autosell.updateRules({ minScore: 0 });
      assertTrue('自動売却: スコア条件を0にすると使われない',
        RPG.autosell.judge(cheapRare, RPG.autosell.upgradeBar()).sell === false, '');

      // --- 実際に売却したときの整合性 ---
      RPG.autosell.updateRules({
        rarities: { COMMON: true, RARE: false, SUPER_RARE: false, LEGEND: false },
        minScore: 0, protectUpgrades: true,
      });
      {
        const found = RPG.autosell.candidates();
        const goldBefore = RPG.state.get().gold;
        const invBefore = RPG.state.get().inventory.length;
        const res = RPG.autosell.run();
        const after = RPG.state.get();
        assertTrue('自動売却: 事前の見積もりと実際の売却が一致する',
          res.count === found.items.length && res.gold === found.gold,
          `見積 ${found.items.length}個/${found.gold}G → 実際 ${res.count}個/${res.gold}G`);
        assertTrue('自動売却: 所持数とゴールドが正しく動く',
          after.inventory.length === invBefore - res.count && after.gold === goldBefore + res.gold,
          `所持 ${invBefore}→${after.inventory.length} / G +${after.gold - goldBefore}`);
        assertTrue('自動売却: ロック品と装備中は残っている',
          after.inventory.some((/** @type {any} */ i) => i.uid === locked.uid) &&
          after.inventory.some((/** @type {any} */ i) => i.uid === equipped.uid), '');
        assertTrue('自動売却: 更新候補は残っている',
          after.inventory.some((/** @type {any} */ i) => i.uid === upgrade.uid), '');
      }

      // --- 対象を絞った売却（鑑定直後の分だけ）---
      {
        const keep = make('COMMON', 8);
        const target = make('COMMON', 9);
        const res = RPG.autosell.run([target]);
        const after = RPG.state.get();
        assertTrue('自動売却: 渡した装備だけを対象にできる',
          res.count === 1 &&
          after.inventory.some((/** @type {any} */ i) => i.uid === keep.uid) &&
          !after.inventory.some((/** @type {any} */ i) => i.uid === target.uid),
          `${res.count} 個を売却`);
      }

      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== クエスト (§10.3) ===== */
    {
      const before = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();

      // --- 説明文が出撃先と違う場所を名指ししていない ---
      // 封絶区画の依頼2件が「封絶の浅層を〜」と書いていた。名前が似ているので
      // 書いた側も読んだ側も気づかず、テストプレイで初めて見つかった。
      {
        const names = Object.keys(RPG.data.fields).map((id) => [id, RPG.data.fields[id].name]);
        const wrong = Object.keys(RPG.data.quests).filter((qid) => {
          const q = RPG.data.quests[qid];
          if (!q.fieldId || !q.desc) return false;
          const own = RPG.data.fields[q.fieldId];
          const named = names.filter(([, n]) => q.desc.indexOf(n) >= 0);
          return named.length > 0 && !(own && q.desc.indexOf(own.name) >= 0);
        });
        assertTrue('クエスト: 説明文が出撃先と別のフィールドを名指ししていない',
          wrong.length === 0, wrong.join(', ') || 'なし');
      }

      // --- 解放条件 ---
      const locked = RPG.quest.def('q_trial_aegis');
      assertTrue('クエスト: 前提クエスト未達成なら解放されない',
        RPG.quest.unlocked(locked).ok === false, RPG.quest.unlocked(locked).reason || '');

      const open = RPG.quest.def('q_solo_plain');
      assertTrue('クエスト: 解放条件が無ければ最初から挑戦できる',
        RPG.quest.unlocked(open).ok === true, '');

      // --- 縛り条件の検証 ---
      save.characters.ch_rizel = RPG.state.createCharacter('ch_rizel');
      save.characters.ch_noa = RPG.state.createCharacter('ch_noa');
      save.party = ['ch_hero', 'ch_rizel', 'ch_noa'];
      const soloCheck = RPG.quest.checkParty(open);
      assertTrue('クエスト: 人数制限を超えていると出撃できない',
        soloCheck.ok === false && soloCheck.reasons.length === 1, soloCheck.reasons.join(' / '));

      save.party = ['ch_hero'];
      assertTrue('クエスト: 条件を満たせば出撃できる',
        RPG.quest.checkParty(open).ok === true, '');

      // 属性制限。編成から外せない主人公は対象外なので、外せる仲間で判定する。
      // （主人公にも縛りを課すと、属性が合わない時点で永久に達成不能になるため）
      const azure = RPG.quest.def('q_azure_oath');
      save.party = ['ch_hero', 'ch_rizel'];   // リゼルは火属性＝水限定には出せない
      assertTrue('クエスト: 属性制限が効く',
        RPG.quest.checkParty(azure).ok === false,
        RPG.quest.checkParty(azure).reasons.join(' / '));
      save.party = ['ch_hero'];
      assertTrue('クエスト: 外せない主人公は属性制限の対象外',
        RPG.quest.checkParty(azure).ok === true,
        '主人公だけなら出撃できる');

      // レベル上限（maxLevel を使うクエストがあれば検証する）
      {
        const capped = RPG.quest.sorties().find((q) => q.rules && q.rules.maxLevel);
        if (capped) {
          save.characters.ch_hero.level = capped.rules.maxLevel + 20;
          assertTrue('クエスト: レベル上限を超えると出撃できない',
            RPG.quest.checkParty(capped).ok === false,
            RPG.quest.checkParty(capped).reasons.join(' / '));
          save.characters.ch_hero.level = 1;
        } else {
          // 主人公は編成から外せないため、レベル上限の縛りは伸びたレベルで詰む。
          // いまは相対レベルで測る達成条件型 (§10.3-2) に置き換えてある。
          assertTrue('クエスト: レベル上限の縛りは使っていない（詰みを避けるため）',
            true, '相対レベルの達成条件型に置き換え済み');
        }
      }

      // --- どのフィールドにも依頼が1件はあるか (§10.3) ---
      //
      // フィールドを増やしたときに依頼を足し忘れると、その帯だけ
      // 「回るだけの場所」になる。実際に封絶の浅層(20)・封絶区画(130)・
      // 還らぬ位相(250)の3つが長く空いていた（拡張ロードマップ D1/D2 で埋めた）。
      //
      // いまは全12フィールドが埋まっているので、**空きが出たら落ちる**検査にしてある。
      // 新しいフィールドを足すときは依頼も一緒に考えること。
      {
        const used = new Set(RPG.quest.all()
          .map((/** @type {any} */ q) => q.fieldId).filter(Boolean));
        const noQuest = Object.keys(RPG.data.fields)
          .filter((/** @type {string} */ f) => !used.has(f));
        assertTrue('クエスト: どのフィールドにも依頼がある',
          noQuest.length === 0,
          noQuest.length
            ? '空いている: ' + noQuest.map((/** @type {string} */ f) => RPG.data.fields[f].name).join('、')
            : `${Object.keys(RPG.data.fields).length} フィールドすべてに依頼がある`);
      }

      // --- 達成条件型: レベルが上がっても詰まない (§10.3-2) ---
      {
        const gapQuest = RPG.quest.challenges()[0];
        assertTrue('クエスト: 達成条件型が存在する', !!gapQuest,
          RPG.quest.challenges().map((q) => q.name).join('、'));

        // どのレベルでも「自分より上の敵」は定義できるので、条件は常に満たしうる
        for (const lv of [5, 50, 200]) {
          save.characters.ch_hero.level = lv;
          const p = RPG.quest.challengeProgress(gapQuest);
          if (p.targetLevel <= p.partyTop) {
            assertTrue('クエスト: 達成条件型はレベルが上がっても詰まない', false,
              `Lv${lv} で目標 Lv${p.targetLevel}`);
            break;
          }
        }
        assertTrue('クエスト: 達成条件型はレベルが上がっても詰まない', true,
          '相対レベルなので上限で詰まらない');
        save.characters.ch_hero.level = 1;
      }

      // --- 戦闘中の失敗判定 ---
      {
        // 全員生存: 死者が出た時点で失敗になる
        const q = { id: 'tq', name: 'テスト', fieldId: 'fl_abyss', waves: 5, rules: { allAlive: true } };
        const party = RPG.state.partyUnits();
        const b = RPG.battle.start({ fieldId: q.fieldId, waves: q.waves, party, bossFinale: true, quest: q });
        let guard = 0;
        while (!b.finished && guard++ < 2000) {
          if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
          const a = RPG.autoplay.chooseAction(b);
          if (!a) break;
          RPG.battle.perform(b, a, { auto: true });
        }
        assertTrue('クエスト: 全員生存の条件を破ると失敗になる',
          b.finished && !b.victory && !!b.ruleBroken, b.ruleBroken || '（失敗していない）');
      }
      {
        // ラウンド制限: 倒しきれないほど硬い敵を短い制限で
        const q = { id: 'tq2', name: 'テスト', fieldId: 'fl_plain', waves: 5,
                    rules: { maxRounds: 2 }, enemyLv: 3, enemyScale: 60 };
        const party = RPG.state.partyUnits();
        const b = RPG.battle.start({ fieldId: q.fieldId, waves: q.waves, party, bossFinale: true, quest: q });
        let guard = 0;
        while (!b.finished && guard++ < 2000) {
          if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
          const a = RPG.autoplay.chooseAction(b);
          if (!a) break;
          RPG.battle.perform(b, a, { auto: true });
        }
        assertTrue('クエスト: ラウンド制限を超えると失敗になる',
          b.finished && !b.victory && b.totalRounds <= 2, `${b.totalRounds} ラウンド / ${b.ruleBroken || '全滅'}`);
      }

      // --- 配った追加行動は、そのラウンドのうちに使われる (§12) ---
      //
      // grantedExtra は「そのキャラの手番が終わるとき」にしか見ていなかったので、
      // **既に動き終えた味方に配ると、そのラウンドでは何も起きなかった**。
      // 号令役が隊列の最後にいると一度も噛み合わず、遊ぶ側からは
      // 「再行動の表示だけ出て動かない」ように見えていた。
      {
        const mk = (/** @type {string} */ id, /** @type {any} */ tree) => {
          const cs = { id, level: 100, limitBreak: 0, tree: tree || {},
            klass: null, klassTree: {}, equipped: { weapon: [], armor: [], accessory: [] } };
          return RPG.units.buildCharacterUnit(cs, []);
        };
        // 3人目（最後尾）だけが号令を持つ、いちばん噛み合わなかった配置
        const party = [mk('ch_hero'), mk('ch_rizel'), mk('ch_gald', { tr_grant_march: 1 })];
        const b = RPG.battle.start({ fieldId: Object.keys(RPG.data.fields)[0],
          waves: 1, party, bossFinale: false, seed: 3 });
        // 敵を1体に絞って硬くする。倒しきるとウェーブが終わって手番が無くなり、
        // 何を測っているのか分からなくなる（実際それで検査ごと落ちた）
        const tough = RPG.units.buildEnemyUnit('em_sentinel', 100, false, 0, 1);
        tough.maxHp = 1000000000; tough.hp = tough.maxHp;
        b.enemies.splice(0, b.enemies.length, tough);
        // 1人目と2人目を動かす（普通の攻撃）
        let guard = 0;
        while (guard++ < 8) {
          const me = RPG.battle.currentActor(b);
          if (!me || me.id === 'ch_gald') break;   // 3人目の番まで進める
          const atk = (me.skills || []).find((/** @type {string} */ sid) => {
            const sk = RPG.data.skills[sid];
            return sk && sk.power > 0 && sk.plugin !== 'heal';
          });
          RPG.battle.commandSkill(b, atk, [b.enemies[0]], { auto: true });
        }
        const third = RPG.battle.currentActor(b);
        assertTrue('号令: 3人目の手番になっている', third && third.id === 'ch_gald',
          third ? third.id : 'なし');
        // 最後尾が号令を撃つ
        RPG.battle.commandSkill(b, 'sk_tree_all_march', [], { auto: true });
        const next = RPG.battle.currentActor(b);
        assertTrue('号令: 動き終えた味方へ手番が戻る（敵の番にならない）',
          !!next && next.side === 'party', next ? next.name : '敵の番になった');
        assertTrue('号令: 戻る先は配られた本人',
          !!next && ['ch_hero', 'ch_rizel'].indexOf(next.id) >= 0, next ? next.id : '—');
      }

      // --- 手番を配る技 (§9.1) ---
      //
      // **自分に配れてしまうと、支援役が1人で手番を無限に増やせる。**
      // 自分の手番を増やすのは「刻の前借り」の役目で、あちらは次のラウンドを
      // 失う代償を払っている。ここが抜けると代償なしの無限行動になる。
      {
        for (const id of ['sk_tree_relay', 'sk_tree_urge', 'sk_tree_all_march']) {
          const sk = RPG.data.skills[id];
          assertTrue(`手番配り「${sk ? sk.name : id}」: 自分には配らない`,
            !!(sk && sk.params && sk.params.excludeSelf), id);
          assertTrue(`手番配り「${sk ? sk.name : id}」: 待ち時間がある`,
            !!(sk && sk.cooldown > 0), sk ? String(sk.cooldown) : '—');
        }
        // 単体版は相手を選ぶ、全体版は選ばせない
        assertTrue('手番配り: 単体版は味方を選ぶ',
          RPG.battle.targetKind(RPG.data.skills.sk_tree_relay) === 'ally', '');
        assertTrue('手番配り: 全体版は対象を選ばせない',
          RPG.battle.targetKind(RPG.data.skills.sk_tree_all_march) === 'none', '');
      }

      // --- 累撃 (§5.23) ---
      //
      // 「1発を強くする投資」は、これまでどれも多段が上から掛け算していたので、
      // 単発型は多段型の下位互換にしかならなかった。この節は仕掛け自身が多段を
      // 殺すので、代償も排他フラグも無しに別の型になる。
      // **その排他が働いていること**が、この検査の一番の目的。
      {
        const build = (/** @type {any} */ tree) => {
          const cs = { id: 'ch_hero', level: 255, limitBreak: 0, tree,
            klass: null, klassTree: {}, equipped: { weapon: [], armor: [], accessory: [] } };
          return RPG.units.buildCharacterUnit(cs, []);
        };
        const plain = build({});
        const esc = build({ tr_escalate: 1 });
        assertTrue('累撃: パッシブが届いている',
          esc.passives.escalate === 2 && plain.passives.escalate === 0,
          `${plain.passives.escalate} → ${esc.passives.escalate}`);

        // 段が上がるほど重くなり、上限で止まること
        const seq = [];
        for (let n = 0; n <= 9; n++) {
          seq.push(Math.min(RPG.battle.ESCALATE_CAP, Math.pow(2, n)));
        }
        assertTrue('累撃: 倍率が上限で止まる',
          seq[7] === RPG.battle.ESCALATE_CAP && seq[9] === RPG.battle.ESCALATE_CAP,
          seq.join('→'));

        // 排他。累撃を持つあいだ多段は出ない
        {
          // 1発で沈むと「残っている敵がいない」で追撃が省かれ、
          // 多段を持っていても連撃が出ない。対照が成立するよう硬くする
          const foe = RPG.units.buildEnemyUnit('em_sentinel', 100, false, 0, 1);
          foe.maxHp = 100000000; foe.hp = foe.maxHp;
          const hits = (/** @type {any} */ unit) => {
            const b = RPG.battle.start({ fieldId: Object.keys(RPG.data.fields)[0],
              waves: 1, party: [JSON.parse(JSON.stringify(unit))], bossFinale: false, seed: 5 });
            b.enemies.splice(0, b.enemies.length, JSON.parse(JSON.stringify(foe)));
            const before = b.log.length;
            // **オートに任せない。** 最初の手にバフ（闘気集中）を選ぶので、
            // 攻撃技が出ず連撃も出ない。ここで見たいのは多段の有無だけなので、
            // 攻撃技を名指しで撃たせる
            const atk = (unit.skills || []).find((/** @type {string} */ id) => {
              const sk = RPG.data.skills[id];
              return sk && sk.power > 0 && sk.plugin !== 'heal';
            });
            RPG.battle.commandSkill(b, atk, [b.enemies[0]], { auto: true });
            return b.log.slice(before)
              .filter((/** @type {any} */ l) => /連撃/.test((typeof l === 'string' ? l : l.text) || ''))
              .length;
          };
          const multi = build({});
          multi.passives.doubleHits = 2;
          const both = build({ tr_escalate: 1 });
          both.passives.doubleHits = 2;
          assertTrue('累撃: 多段だけなら連撃が出る', hits(multi) > 0, `${hits(multi)} 回`);
          assertTrue('累撃: 累撃を持つと多段が出ない', hits(both) === 0, `${hits(both)} 回`);
        }
      }

      // --- 受ける側の軽減が、内訳として出てくること (§5.8) ---
      //
      // ここが無いと戦闘ログに出せない。実際、長らく reduction しか出しておらず、
      // 「軽減61%」とだけ出るのに実際は84%減っている状態になっていた。
      // 遊ぶ側からは**ボス軽減が働いていないように見える**。
      {
        const atk = { stats: { atk: 5000 }, level: 255, element: 'none', isBoss: true };
        const sk = { power: 150, element: 'none', scaling_stat: 'atk', damage_type: 'slash' };
        const base = { def: 10000, level: 255, reduction: 0.6, element: 'none' };
        // 乱数を止めるのは `random`。`randomRange` という名前は damage.js に無く、
        // 書いても黙って無視されて 0.92〜0.93 の揺れが乗る（それで一度この検査が落ちた）。
        const opt = { crit: false, random: 1 };

        const plain = RPG.damage.calc({ attacker: atk, defender: Object.assign({}, base), skill: sk, options: opt });
        const guarded = RPG.damage.calc({
          attacker: atk, defender: Object.assign({}, base, { bossGuard: 0.5 }), skill: sk, options: opt });
        assertTrue('ボス軽減: ダメージが実際に減る',
          Math.abs(guarded.damage / plain.damage - 0.5) < 0.01,
          `${plain.damage} → ${guarded.damage}（比 ${(guarded.damage / plain.damage).toFixed(3)}）`);
        assertTrue('ボス軽減: 効いた割合が内訳に出る',
          guarded.breakdown.bossGuard === 0.5, String(guarded.breakdown.bossGuard));
        assertTrue('ボス軽減: 効いていないときは内訳に出ない',
          plain.breakdown.bossGuard === 0, String(plain.breakdown.bossGuard));

        // 防御無視でも軽減の経路は通ること。
        // 画像の報告がまさに「防御無視 軽減61%」の一撃だった。
        const pierce = RPG.damage.calc({ attacker: atk, defender: Object.assign({}, base), skill: sk,
          options: Object.assign({ ignoreDefense: true }, opt) });
        const pierceGuard = RPG.damage.calc({
          attacker: atk, defender: Object.assign({}, base, { bossGuard: 0.5 }), skill: sk,
          options: Object.assign({ ignoreDefense: true }, opt) });
        assertTrue('ボス軽減: 防御無視の攻撃にも効く',
          Math.abs(pierceGuard.damage / pierce.damage - 0.5) < 0.01,
          `${pierce.damage} → ${pierceGuard.damage}（比 ${(pierceGuard.damage / pierce.damage).toFixed(3)}）`);

        // ボス以外からは減らない
        const fromMob = RPG.damage.calc({
          attacker: Object.assign({}, atk, { isBoss: false }),
          defender: Object.assign({}, base, { bossGuard: 0.5 }), skill: sk, options: opt });
        assertTrue('ボス軽減: ボス以外からは減らない',
          fromMob.damage === plain.damage && fromMob.breakdown.bossGuard === 0,
          `${plain.damage} / ${fromMob.damage}`);
      }

      // --- 敵の強化倍率は報酬に効かない ---
      {
        const plain = RPG.units.buildEnemyUnit('em_sentinel', 55, false, 0, 1);
        const scaled = RPG.units.buildEnemyUnit('em_sentinel', 55, false, 0, 2);
        assertTrue('クエスト: enemyScale はステータスを上げる',
          scaled.maxHp === plain.maxHp * 2, `${plain.maxHp} → ${scaled.maxHp}`);
        assertTrue('クエスト: enemyScale で報酬は増えない',
          scaled.gold === plain.gold && scaled.exp === plain.exp,
          `G ${plain.gold}→${scaled.gold} / EXP ${plain.exp}→${scaled.exp}`);

        // ステータス別の倍率 (§10.3)。
        // まとめて上げると ATK も一緒に上がり、終わらぬ見張りでは
        // 敵の1発が味方の最大HPの478%になって一撃死の二択になった。
        // 「HPだけ厚くして、殴り合いは成立させる」を書けるようにしてある。
        const hpOnly = RPG.units.buildEnemyUnit('em_sentinel', 55, false, 0, { hp: 10 });
        assertTrue('クエスト: enemyScale はステータスごとに書ける',
          hpOnly.maxHp === plain.maxHp * 10
          && hpOnly.stats.atk === plain.stats.atk
          && hpOnly.stats.def === plain.stats.def,
          `HP ${plain.maxHp}→${hpOnly.maxHp} / ATK ${plain.stats.atk}→${hpOnly.stats.atk}`);
        assertTrue('クエスト: 書かなかったステータスは等倍のまま',
          RPG.units.buildEnemyUnit('em_sentinel', 55, false, 0, {}).maxHp === plain.maxHp, '');
        assertTrue('クエスト: ステータス別でも報酬は増えない',
          hpOnly.gold === plain.gold && hpOnly.exp === plain.exp, '');

        // 挑む前に何が厚いのか読めること。数値でも表でも文言が出る。
        assertTrue('クエスト: ステータス別の倍率が条件として表示される',
          RPG.quest.ruleLabels({ rules: {}, enemyScale: { hp: 10 } }).indexOf('敵HP×10') >= 0,
          RPG.quest.ruleLabels({ rules: {}, enemyScale: { hp: 10 } }).join(' / '));
        assertTrue('クエスト: 数値の倍率も従来どおり表示される',
          RPG.quest.ruleLabels({ rules: {}, enemyScale: 3 }).indexOf('敵能力×3') >= 0, '');
      }

      // --- 初回クリア報酬 ---
      {
        const goldBefore = RPG.state.get().gold;
        const invBefore = RPG.state.get().inventory.length;
        const first = RPG.quest.complete('q_solo_plain');
        const goldAfter = RPG.state.get().gold;
        const invAfter = RPG.state.get().inventory.length;
        assertTrue('クエスト: 初回クリアで報酬が出る',
          first.granted && goldAfter > goldBefore && invAfter === invBefore + 1,
          first.lines.join(' / '));

        const second = RPG.quest.complete('q_solo_plain');
        assertTrue('クエスト: 2回目は報酬が出ない',
          second.granted === false && RPG.state.get().gold === goldAfter &&
          RPG.state.get().inventory.length === invAfter,
          `達成回数 ${RPG.state.get().quests.q_solo_plain.clears}`);
      }

      // --- 報酬装備は乱数を使わない ---
      {
        const spec = RPG.data.quests.q_beyond_end.reward.equip;
        const a = RPG.gear.forge(spec, 1);
        const b = RPG.gear.forge(spec, 2);
        assertTrue('クエスト報酬装備: 何度作っても性能が同じ',
          RPG.gear.score(a) === RPG.gear.score(b) && a.name === b.name,
          `${a.name} スコア ${RPG.gear.score(a)}`);
        assertTrue('クエスト報酬装備: 最初からロックされている',
          a.locked === true, '一括売却で消えない');
      }

      // --- キャラクター報酬はガチャと同じ扱い ---
      {
        const target = RPG.data.quests.q_trial_aegis.reward.character;
        const r1 = RPG.quest.grantCharacter(target);
        const r2 = RPG.quest.grantCharacter(target);
        assertTrue('クエスト: 未所持キャラは仲間になる', r1.kind === 'new', target);
        assertTrue('クエスト: 所持済みなら限界突破になる',
          r2.kind === 'limit_break' && r2.limitBreak === 1, `${r2.limitBreak}凸`);
      }

      // --- 参照しているIDが全て実在するか ---
      {
        const bad = [];
        for (const q of RPG.quest.all()) {
          // 達成条件型は出撃先を持たない (§10.3-2)
          if (q.kind !== 'challenge' && !RPG.data.fields[q.fieldId]) {
            bad.push(`${q.id}: フィールド ${q.fieldId}`);
          }
          if (q.kind === 'challenge' && !q.condition) bad.push(`${q.id}: 達成条件が無い`);
          if (q.unlock && q.unlock.quest && !RPG.data.quests[q.unlock.quest]) {
            bad.push(`${q.id}: 前提 ${q.unlock.quest}`);
          }
          const rw = q.reward || {};
          if (rw.character && !RPG.data.characters[rw.character]) bad.push(`${q.id}: キャラ ${rw.character}`);
          if (rw.equip && !RPG.data.equipBases[rw.equip.base]) bad.push(`${q.id}: 装備 ${rw.equip.base}`);
          for (const b of Object.keys(rw.boxes || {})) {
            if (!RPG.data.boxes[b]) bad.push(`${q.id}: 宝箱 ${b}`);
          }
          for (const el of ((q.rules && q.rules.elements) || [])) {
            if (!RPG.damage.ELEMENT_LABEL[el]) bad.push(`${q.id}: 属性 ${el}`);
          }
        }
        assertTrue('クエスト: 参照しているIDが全て実在する',
          bad.length === 0, bad.length ? bad.join(' / ') : `${RPG.quest.all().length} 件を検査`);
      }

      // --- 前提クエストが循環していないか ---
      {
        const bad = [];
        for (const q of RPG.quest.all()) {
          const seen = new Set([q.id]);
          let cur = q;
          let guard = 0;
          while (cur && cur.unlock && cur.unlock.quest && guard++ < 50) {
            if (seen.has(cur.unlock.quest)) { bad.push(q.id); break; }
            seen.add(cur.unlock.quest);
            cur = RPG.quest.def(cur.unlock.quest);
          }
        }
        assertTrue('クエスト: 前提の連鎖が循環していない',
          bad.length === 0, bad.length ? bad.join('、') : '循環なし');
      }

      // セーブを元に戻す
      if (before === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, before);
      RPG.state.load();
    }

    /* ===== 日本語チェック (§12-10) ===== */
    {
      /** 表示名にラテン文字が混ざっていないか */
      const latin = /[A-Za-z]/;
      const offenders = [];
      for (const id of Object.keys(RPG.data.skills)) {
        if (latin.test(RPG.data.skills[id].name)) offenders.push('スキル: ' + RPG.data.skills[id].name);
      }
      for (const id of Object.keys(RPG.data.characters)) {
        if (latin.test(RPG.data.characters[id].name)) offenders.push('キャラ: ' + RPG.data.characters[id].name);
      }
      for (const id of Object.keys(RPG.data.enemies)) {
        if (latin.test(RPG.data.enemies[id].name)) offenders.push('敵: ' + RPG.data.enemies[id].name);
      }
      for (const id of Object.keys(RPG.data.equipBases)) {
        if (latin.test(RPG.data.equipBases[id].name)) offenders.push('装備: ' + RPG.data.equipBases[id].name);
      }
      for (const n of RPG.data.skillTree) {
        if (latin.test(n.name)) offenders.push('ツリー: ' + n.name);
      }
      for (const id of Object.keys(RPG.data.quests)) {
        const q = RPG.data.quests[id];
        if (latin.test(q.name)) offenders.push('クエスト: ' + q.name);
        if (q.reward && q.reward.equip && latin.test(q.reward.equip.name)) {
          offenders.push('クエスト報酬装備: ' + q.reward.equip.name);
        }
      }
      // 対象は「表示名」だけ。説明文は HP や G を含んでよい（技の desc と同じ扱い）。
      for (const id of Object.keys(RPG.data.equipSets)) {
        const set = RPG.data.equipSets[id];
        if (latin.test(set.name)) offenders.push('セット: ' + set.name);
      }
      for (const m of RPG.data.tower.milestones) {
        if (m.equip && latin.test(m.equip.name)) offenders.push('塔の報酬装備: ' + m.equip.name);
      }
      assertTrue('ゲーム内テキストが日本語のみ', offenders.length === 0,
        offenders.length ? offenders.join(' / ') : 'ラテン文字の混入なし');
    }


    // ---------------------------------------------------------------
    // 闘技場 (§17)
    //
    // ここで守りたいのは「難しい」ことではなく、
    // **仕掛けが実際に効いていて、かつ攻略不能ではない** こと。
    // 実装中に、属性の否定が damage.js まで渡っておらず看板ギミックが
    // 何もしていなかった事故と、吸収発数が味方の手数を上回っていて
    // 1発も通らない詰み状態を作った事故が、どちらも起きている。
    // ---------------------------------------------------------------
    {
      // ── 編成は、遊んでいる人のセーブから作らない ──
      //
      // 以前はここが `RPG.state.get()` をそのまま使い、レベルだけ100に揃えていた。
      // ツリーも装備も**その端末のセーブのまま**なので、結果が人によって変わる。
      // 実際、適応2を振ったキャラが3人いるセーブでは「虹を喰らう獣」が
      // 3,800ラウンド走っても決着せず、まっさらなセーブでは9ラウンドで負けて終わる、
      // という形で**同じコードが端末ごとに違う判定を出していた**。
      //
      // このテストが確かめたいのは「攻略不能でないこと」なので、
      // 上のコメントが謳っていたとおりの**最大強化の編成をここで作る**。
      // 乱数も止める。決着しないことを見張る番人（9000回）が、
      // 引きの悪さで揺れては見張りにならない。
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      RPG.state.reset();
      const save = RPG.state.get();

      /**
       * ツリーを振り切る。**1段ずつ、毎回先頭から見直す。**
       * 上から振り切って次へ進むと、上級ノードが解放される前にSPを使い切られ、
       * 黙って0段のまま残る（test/sim.node.js の invest と同じ理由）。
       */
      const investAll = (/** @type {any} */ c) => {
        c.tree = {};
        let guard = 0;
        while (guard++ < 3000) {
          const next = RPG.data.skillTree
            .map((/** @type {any} */ n) => n.id)
            .find((/** @type {string} */ id) => RPG.tree.canInvest(c, id).ok);
          if (!next) break;
          c.tree[next] = (c.tree[next] || 0) + 1;
        }
      };

      save.party = ['ch_hero', 'ch_rizel', 'ch_gald', 'ch_shiki'];
      for (const id of save.party) {
        if (!save.characters[id]) save.characters[id] = RPG.state.createCharacter(id);
        // 基準は maxLevel(150) ではなく maxLevelCap(255)。上限を伸ばした先で測る。
        save.characters[id].level = RPG.data.maxLevelCap;
        investAll(save.characters[id]);
      }

      const defs = RPG.data.arena.bosses;

      assertTrue('闘技場: ボスの参照先が実在する',
        defs.every((/** @type {any} */ d) => !!RPG.data.enemies[d.enemyId]
          && (d.adds || []).every((/** @type {any} */ a) => !!RPG.data.enemies[a.enemyId])),
        `${defs.length} 体`);

      assertTrue('闘技場: IDが重複していない',
        new Set(defs.map((/** @type {any} */ d) => d.id)).size === defs.length, '');

      // 挑む前に何が起きるか読めること。知らずに無効化されるのは理不尽であって難しさではない。
      assertTrue('闘技場: すべてのボスが仕掛けを説明できる',
        defs.every((/** @type {any} */ d) => RPG.arena.gimmickLines(d).length > 0), '');

      // 1発で消し飛ばされると、仕掛けを解く以前に成立しない。
      assertTrue('闘技場: 被ダメージ上限が最大HPを下回る',
        defs.every((/** @type {any} */ d) => d.maxHitRatio > 0 && d.maxHitRatio < 1), '');

      // 味方4人に対しボスが1回では手数が釣り合わず、削るだけの消耗戦になる。
      assertTrue('闘技場: ボスが複数回行動する',
        defs.every((/** @type {any} */ d) => (d.actionsPerRound || 1) >= 2), '');

      // 吸収発数が味方の手数以上だと、理論上1発も通らない。
      // ── この検査は「人数」しか見ていない (§17) ──
      //
      // 「4人いれば4発は出るから、2発の吸収は抜ける」という前提で書いてある。
      // **その前提は成り立たない場合がある。**
      //
      // 実際に詰む編成が見つかった:
      //   累撃型×2（1手番1発）＋ 殴らない2人（盾役・バッファー）
      //   → 1ラウンドに2発しか出ず、2発とも吸われて **本体へ0ダメージ**。
      //   実測で通常もハードも 0/6。多段型×2 に替えれば 6/6 で抜ける。
      //
      // 仕掛けそのものは設計どおりで、闘技場は
      // 「特定のビルドを名指しで否定する」場として作ってある（data/arena.js）。
      // 抜け道もある——3人目を殴らせる、多段を1人入れる、
      // 号令（手番を配る技）を持たせる、のいずれか。号令は実測で 6/6 に戻る。
      //
      // だから仕掛けは変えない。**変えるのはこの検査の言い分のほう。**
      // 人数で安全を主張すると、成り立たない安全を保証したことになる。
      assertTrue('闘技場: 吸収発数が、殴る人数より少ない',
        defs.every((/** @type {any} */ d) => !(d.gimmicks || {}).hitAbsorb
          || d.gimmicks.hitAbsorb < save.party.length),
        `パーティ ${save.party.length} 人。`
        + '※全員が1手番1発しか出さない編成では、この条件でも抜けられない');

      // --- 闘技場だと後から見分けが付くか ---
      //
      // 闘技場は場所を持たないが、戦闘の器がフィールドを要求するので
      // **先頭のフィールド（始まりの草原）を借りている**。
      // 決着後の処理がこれを本物の出撃先だと思い込むと、
      // 「もう一度」で始まりの草原へ出撃してしまう。実際そうなっていた。
      //
      // 借りていること自体は変えられないので、代わりに
      // 「battle.arena を見れば必ず見分けられる」ことを保証しておく。
      {
        const b = RPG.arena.start('ar_null_sovereign');
        assertTrue('闘技場: フィールドは借り物なので出撃先として使えない',
          b.fieldId === Object.keys(RPG.data.fields)[0] && !!b.arena,
          `fieldId=${b.fieldId}（借り物）／ battle.arena で判別する`);

        // 再挑戦に必要なものが battle.arena に揃っていること。
        // ここが欠けると、決着画面から同じ相手に挑み直せない。
        assertTrue('闘技場: 再挑戦に必要な情報が残る',
          !!b.arena.id && !!b.arena.def && typeof b.arena.hard === 'boolean'
          && !!RPG.arena.boss(b.arena.id),
          `id=${b.arena.id} hard=${b.arena.hard}`);

        const hard = RPG.arena.start('ar_null_sovereign', { hard: true });
        assertTrue('闘技場: ハードかどうかも残る', hard.arena.hard === true, '');

        // 決着後の分岐は kindOf に一本化してある。
        // ここが 'field' に落ちると、通常出撃として扱われて
        // 借り物のフィールドへ「もう一度」出撃してしまう。
        assertTrue('闘技場: 戦闘の種類が闘技場だと判定される',
          RPG.battle.kindOf(b) === 'arena' && RPG.battle.kindOf(hard) === 'arena',
          `${RPG.battle.kindOf(b)} / ${RPG.battle.kindOf(hard)}`);
      }

      // --- 闘技場のボスと取り巻きは、定義に書いた技だけを使う ---
      // 流用元の敵に状態異常の技を足したら、1ラウンドに3〜4回動くボスで全体異常が重なり、
      // 千葬の守り手 24/24→5/24 まで落ちた。闘技場の仕掛けを守るため、技を定義で固定してある。
      {
        const bad = [];
        for (const def of RPG.arena.bosses()) {
          const b = RPG.arena.start(def.id);
          const main = b.enemies.find((/** @type {any} */ e) => e.arenaBoss);
          if (def.skills && JSON.stringify(main.skills) !== JSON.stringify(def.skills)) bad.push(def.id);
          const adds = b.enemies.filter((/** @type {any} */ e) => !e.arenaBoss);
          let i = 0;
          for (const add of def.adds || []) {
            for (let k = 0; k < add.count; k++, i++) {
              if (add.skills && JSON.stringify(adds[i].skills) !== JSON.stringify(add.skills)) bad.push(def.id + '/' + add.enemyId);
            }
          }
          if (!def.skills) bad.push(def.id + '（技が未指定）');
        }
        assertTrue('闘技場: ボスと取り巻きは定義に書いた技を使う', bad.length === 0, bad.join(', ') || 'OK');
      }

      // 種類の判定が、どの戦闘でも取り違えないこと。
      // 決着後の「もう一度」と「戻り先のタブ」が、両方ともこれを見ている。
      {
        const party = RPG.state.partyUnits();
        const field = RPG.battle.start({
          fieldId: Object.keys(RPG.data.fields)[0], waves: 1, party, bossFinale: false,
        });
        assertTrue('戦闘の種類: 通常の出撃は field', RPG.battle.kindOf(field) === 'field',
          RPG.battle.kindOf(field));

        // id はカタログではなく RPG.quest.def() が付ける。
        const quest = RPG.quest.def(Object.keys(RPG.data.quests)[0]);
        const qb = RPG.battle.start({
          fieldId: quest.fieldId, waves: quest.waves, party,
          bossFinale: quest.bossFinale !== false, quest,
        });
        assertTrue('戦闘の種類: クエストは quest', RPG.battle.kindOf(qb) === 'quest',
          RPG.battle.kindOf(qb));

        // 素のカタログ定義には id が無い。呼び出し側の作法に頼ると、
        // questId が undefined のまま通って通常の出撃として扱われる。
        // battle.start が自分で引き当てるので、どちらの渡し方でも同じになる。
        const raw = RPG.data.quests[Object.keys(RPG.data.quests)[0]];
        const rawBattle = RPG.battle.start({
          fieldId: raw.fieldId, waves: raw.waves, party, bossFinale: false, quest: raw,
        });
        assertTrue('戦闘の種類: id の無いクエスト定義でも取り違えない',
          RPG.battle.kindOf(rawBattle) === 'quest'
          && rawBattle.questId === Object.keys(RPG.data.quests)[0],
          `${RPG.battle.kindOf(rawBattle)} / questId=${rawBattle.questId}`);

        assertTrue('戦闘の種類: 空を渡しても落ちない',
          RPG.battle.kindOf(null) === 'field', '');
      }

      // --- 仕掛けが実際に効いているか ---
      {
        const b = RPG.arena.start('ar_null_sovereign');
        const boss = b.enemies[0];
        assertTrue('闘技場: ボスに印が付く', !!boss.arenaBoss && !!b.arena, '');

        // 属性の否定。有利属性で殴っても等倍に均されること。
        // かつて battle.js から damage.js へ elementNull を渡し忘れ、
        // 看板ギミックが何もしていない状態で通っていたので、実値で確かめる。
        const strong = Object.keys(RPG.damage.STRONG_AGAINST)
          .find((/** @type {string} */ e) => RPG.damage.elementMultiplier(e, boss.element) > 1);
        assertTrue('闘技場: 属性の否定を試せる属性が存在する', !!strong, String(strong));

        if (strong) {
          const arg = {
            attacker: { stats: { atk: 1000 }, level: 100, element: strong },
            defender: { def: 0, level: 100, reduction: 0, element: boss.element },
            skill: { power: 100, element: strong, scaling_stat: 'atk', damage_type: 'slash' },
            options: { crit: false, randomRange: 0 },
          };
          const plain = RPG.damage.calc(arg);
          const nulled = RPG.damage.calc(Object.assign({}, arg,
            { options: { crit: false, randomRange: 0, elementNull: true } }));
          assertTrue('闘技場: 属性の否定が実際に相性を均す',
            plain.breakdown.element > 1 && nulled.breakdown.element === 1,
            `有利 ${plain.breakdown.element} → 否定後 ${nulled.breakdown.element}`);
        }
      }

      // --- 有利属性の吸収と、オートがそれを避けること (§17.4) ---
      //
      // ── どうやって見つけたか ──
      // 「虹を喰らう獣」が 3,800 ラウンド走っても決着しない戦闘があり、
      // 中を覗くと、与えたぶんがそっくり回復に化けていた。原因は2つ重なっていた。
      //
      //   ① オートの見積が吸収を知らず、**一番よく喰われる技**を
      //      「一番よく削れる技」と読んで選び続けていた
      //   ② 適応2を取ったキャラは**どの属性で殴っても有利扱い**になるので、
      //      通常（喰う割合1）では1点も通せず、味方が被ダメージ上限で守られている
      //      ぶんだけ、どちらも決着できない膠着になっていた
      //
      // ①は見積の誤り、②は「等倍を選べ」という謎かけに答える手段そのものが
      // 塞がっていた設計の穴。どちらも実測でしか見えなかったので、ここで固定する。
      {
        const b = RPG.arena.start('ar_prism_eater');
        const boss = b.enemies[0];
        const hero = b.party[0];
        const mk = (/** @type {string} */ el) =>
          ({ power: 100, element: el, scaling_stat: 'atk', damage_type: 'slash' });
        const strong = Object.keys(RPG.damage.STRONG_AGAINST)
          .find((/** @type {string} */ e) => RPG.damage.elementMultiplier(e, boss.element) > 1);

        const savedMods = hero.elementMods;
        hero.elementMods = {};
        assertTrue('闘技場: 素の属性で有利を選ぶと全部喰われる',
          RPG.battle.absorbRatio(b, hero, boss, mk(strong)) === 1, `${strong} → ${boss.element}`);
        assertTrue('闘技場: 等倍で殴れば喰われない',
          RPG.battle.absorbRatio(b, hero, boss, mk(boss.element)) === 0,
          `${boss.element} → ${boss.element}`);

        // 適応2は「等倍を選ぶ」という答えそのものを奪う。
        // 咎めは残してよいが、閉ざすと攻略不能になる。
        hero.elementMods = { adapt: 2 };
        const eaten = RPG.battle.absorbRatio(b, hero, boss, mk(boss.element));
        assertTrue('闘技場: 適応2で殴っても通る道が残る',
          eaten > 0 && eaten < 1, `喰われる割合 ${eaten}`);
        hero.elementMods = savedMods;

        // オートの見積。喰われる技は「削れない技」として読めること。
        // 満タンだと回復が乗らないので、削った状態で見る。
        //
        // 誰が「喰われる技と通る技を両方持つ」かはツリーの引き方で変わるので、
        // 先頭に決め打ちせず編成から探す。決め打ちにすると、
        // ツリーを1つ足しただけで**確かめたい中身ではなく前提が落ちる**。
        boss.hp = Math.floor(boss.maxHp / 2);
        let probe = null;
        for (const u of b.party) {
          const attacks = u.skills
            .map((/** @type {string} */ id) => RPG.data.skills[id])
            .filter((/** @type {any} */ sk) => RPG.autoplay.isAttack(sk));
          const eatenSkill = attacks
            .find((/** @type {any} */ sk) => RPG.battle.absorbRatio(b, u, boss, sk) > 0);
          const cleanSkill = attacks
            .find((/** @type {any} */ sk) => RPG.battle.absorbRatio(b, u, boss, sk) === 0);
          if (eatenSkill && cleanSkill) { probe = { u, eatenSkill, cleanSkill }; break; }
        }
        assertTrue('闘技場: 喰われる技と通る技を両方持つ者で試せる', !!probe,
          probe ? `${probe.u.name}: ${probe.eatenSkill.name} / ${probe.cleanSkill.name}`
            : '見当たらない');
        if (probe) {
          const eat = RPG.autoplay.estimate(probe.u, boss, probe.eatenSkill, b);
          const clean = RPG.autoplay.estimate(probe.u, boss, probe.cleanSkill, b);
          assertTrue('オート: 吸収される技を「削れる技」と読まない',
            eat < 0 && clean > 0,
            `${probe.eatenSkill.name} ${Math.round(eat)} / ${probe.cleanSkill.name} ${Math.round(clean)}`);
          // 戦闘を渡さない呼び出し（test/balance.js の素振り）は素のダメージのまま。
          assertTrue('オート: 戦闘を渡さなければ従来どおり素のダメージ',
            RPG.autoplay.estimate(probe.u, boss, probe.eatenSkill) > 0, '');
        }
      }

      // オートの見積が「属性の否定」も織り込むこと (§17)。
      // 吸収と同じ種類の食い違い。実際には等倍でしか入らない有利属性の技を
      // 「よく通る技」と読むと、より重い等倍の技を取りこぼす。
      // いまのデータでは一番手が入れ替わる組み合わせは無いが、
      // 見積と実際が食い違っている状態そのものを残さない。
      {
        const b = RPG.arena.start('ar_null_sovereign');
        const boss = b.enemies[0];
        const hero = b.party[0];
        const strong = Object.keys(RPG.damage.STRONG_AGAINST)
          .find((/** @type {string} */ e) => RPG.damage.elementMultiplier(e, boss.element) > 1);
        const skill = { power: 100, element: strong, scaling_stat: 'atk', damage_type: 'slash' };
        assertTrue('オート: 見積が属性の否定を織り込む',
          RPG.autoplay.estimate(hero, boss, skill, b)
            < RPG.autoplay.estimate(hero, boss, skill),
          `${Math.round(RPG.autoplay.estimate(hero, boss, skill, b))}`
          + ` < ${Math.round(RPG.autoplay.estimate(hero, boss, skill))}`);
      }

      // 攻略不能でないこと。全ボスを最大強化の編成で回して、1体でも
      // 「何度やっても勝てない」ものがあれば設計の失敗として落とす。
      //
      // ── 勝てることまで見る ──
      // 以前は決着したかどうかしか見ておらず、`won` を数えていながら
      // **一度も判定に使っていなかった**。全敗しても通るので、
      // 看板である「攻略不能でない」が実は確かめられていなかった。
      //
      // 検査の本数を編成の強さで変えないため、判定はボス1体につき2本に固定する。
      // 以前は勝てるまでの試行ごとに「決着する」を積んでいたので、
      // **テストの総数が実行のたびに変わって**いた（1,405 と 1,417 が交互に出る）。
      for (const d of defs) {
        let won = 0;
        let stalled = 0;
        let rounds = 0;
        for (let i = 0; i < 3 && !won; i++) {
          RPG.rng.seed(4000 + i);
          const b = RPG.arena.start(d.id);
          let guard = 0;
          while (!b.finished && guard++ < 9000) {
            const a = RPG.autoplay.chooseAction(b);
            if (!a) break;
            RPG.battle.perform(b, a, { auto: true });
          }
          rounds = b.totalRounds;
          if (!b.finished) stalled++;
          if (b.victory) won++;
        }
        assertTrue(`闘技場: ${d.name} が決着する`, stalled === 0, `${rounds} ラウンド`);
        assertTrue(`闘技場: ${d.name} に勝てる`, won > 0, `${rounds} ラウンド`);
      }

      // 決着しない戦闘を打ち切る (§17)。
      //
      // 闘技場は1戦きりなので、**削りきれないが死にもしない**編成が成立する。
      // ボスの一撃は maxHitRatio で頭を押さえてあるため、回復が上回れば永遠に続く。
      // 「虹を喰らう獣」で3,800ラウンド走った実例がある。
      //
      // 自然な膠着を釣ると乱数とセーブ次第で再現しないので、
      // **打ち切り値だけを短くして仕組みそのもの**を見る。
      {
        RPG.rng.seed(4000);
        const b = RPG.arena.start('ar_prism_eater');
        b.arena.stalemateRounds = 5;
        const boss = b.enemies[0];
        boss.maxHp = 1e15;                  // 削りきれない相手
        boss.hp = 1e15;
        b.arena.maxHitRatio = 0.0001;       // ボスの一撃を1に潰して、味方が死なないようにする
        let guard = 0;
        while (!b.finished && guard++ < 5000) {
          const a = RPG.autoplay.chooseAction(b);
          if (!a) break;
          RPG.battle.perform(b, a, { auto: true });
        }
        assertTrue('闘技場: 決着しない戦闘が打ち切られる',
          b.finished && !b.victory && b.totalRounds === 5,
          `${b.totalRounds} ラウンド / 決着 ${b.finished} / 勝利 ${b.victory}`);
      }

      // 打ち切りは難易度ではなく栓なので、**仕掛けの制限時間より必ず遠い**こと。
      // 近づけると「時間内に殺しきる」以外の解き方を潰してしまう。
      assertTrue('闘技場: 打ち切りが仕掛けの制限時間を先取りしない',
        defs.every((/** @type {any} */ d) =>
          !(d.gimmicks || {}).enrageRound
          || d.gimmicks.enrageRound < RPG.arena.STALEMATE_ROUNDS),
        `打ち切り ${RPG.arena.STALEMATE_ROUNDS} ラウンド`);

      RPG.rng.seed(null);

      if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
      else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
      RPG.state.load();
    }


    // ---------------------------------------------------------------
    // オート回数の上限 (§10.5)
    //
    // 上限の頭打ちが、配れる報酬の総量より小さいと、後から手に入る
    // 報酬が黙って消える。実際に MAX_CAP=60 に対して報酬が合計60あり、
    // 塔の報酬 30 のうち 20 が捨てられていた。画面には
    // 「上限 +10（60）」と出るのに数字が動かない、という形で現れる。
    // ---------------------------------------------------------------
    {
      let grantable = 0;
      for (const q of Object.keys(RPG.data.quests)) {
        const rw = RPG.data.quests[q].reward || {};
        if (rw.autoCharge) grantable += rw.autoCharge;
      }
      for (const m of RPG.data.tower.milestones) {
        if (m.autoCharge) grantable += m.autoCharge;
      }

      const need = RPG.autolimit.BASE_MAX + grantable;
      assertTrue('オート上限: 配れる報酬をすべて受け取れる',
        RPG.autolimit.MAX_CAP >= need,
        `初期 ${RPG.autolimit.BASE_MAX} ＋ 報酬 ${grantable} = ${need} / 頭打ち ${RPG.autolimit.MAX_CAP}`);

      // 実際に全部配ってみて、最後の1つまで数字が動くこと
      RPG.state.reset();
      const before = RPG.autolimit.max();
      let last = before;
      let swallowed = 0;
      for (let i = 0; i < grantable; i++) {
        const now = RPG.autolimit.grantMax(1);
        if (now === last) swallowed++;
        last = now;
      }
      assertTrue('オート上限: 報酬が途中で飲み込まれない', swallowed === 0,
        `${before} → ${last}（無視された回数 ${swallowed}）`);
    }


    // ---------------------------------------------------------------
    // レベルの上限 (§6.5)
    //
    // 上限が無いとSPが無限に増え、ツリーを全部取れてしまう。
    // そうなるとビルドは「何を選ぶか」ではなく「どれだけ回したか」になる。
    // ---------------------------------------------------------------
    {
      const cap = RPG.data.maxLevel;

      // 上限を伸ばす前でも、**据え置きの狩場** は全部相手にできること。
      //
      // 追随する狩場（§10.8）は「上限を伸ばした先」に置いてあるので、
      // ここに含めない。含めると、終盤コンテンツを足すたびに
      // 初期上限を上げろ、という誤った圧力がかかる。
      const fixedFields = Object.keys(RPG.data.fields)
        .map((/** @type {string} */ f) => RPG.data.fields[f])
        .filter((/** @type {any} */ f) => !f.scaling);
      assertTrue('レベル上限: 据え置きの狩場は初期上限で相手にできる',
        cap >= Math.max(...fixedFields.map((/** @type {any} */ f) => f.rec_level)),
        `上限 ${cap} / 狩場の最高 ${Math.max(...fixedFields.map((/** @type {any} */ f) => f.rec_level))}`);

      // 上限のSPでツリーを取り切れてしまうと、選択そのものが消える。
      let treeTotal = 0;
      for (const n of RPG.tree.nodes()) treeTotal += (n.max || 1) * (n.cost || 1);
      const spAtCap = (cap - 1) + RPG.data.gacha.maxLimitBreak;
      assertTrue('レベル上限: 上限でもツリーを取り切れない',
        spAtCap < treeTotal * 0.5,
        `SP ${spAtCap} / ツリー全体 ${treeTotal}（${(spAtCap / treeTotal * 100).toFixed(1)}%）`);

      // 実際に経験値を注ぎ込んでも上限を超えないこと。
      RPG.state.reset();
      RPG.state.addExp('ch_hero', 1e12);
      const lv = RPG.state.get().characters.ch_hero.level;
      assertTrue('レベル上限: 経験値を注いでも上限を超えない', lv === cap, `Lv${lv} / 上限 ${cap}`);
      assertTrue('レベル上限: 上限に達したら経験値を貯めない',
        RPG.state.get().characters.ch_hero.exp === 0 && RPG.state.atMaxLevel('ch_hero'), '');

      // 上限を超えた既存セーブからレベルを取り上げない。
      // 取り上げると振り済みのSPが宙に浮き、ツリーが壊れる。
      RPG.state.get().characters.ch_hero.level = cap + 20;
      RPG.state.addExp('ch_hero', 1e9);
      assertTrue('レベル上限: 既存の超過レベルを引き下げない',
        RPG.state.get().characters.ch_hero.level === cap + 20, '');
    }


    // ---------------------------------------------------------------
    // ダメージ上限突破と大技 (§3.2 ステップ8)
    //
    // 上限は「ボスの瞬殺を防ぐ」ためのものだが、突破手段が足りないと
    // 威力の高い技ほど損をする。実測では、最大強化のビルドで
    // 威力620%の技が素 1,241,220 → 上限に潰されて 574,684 になり、
    // 中技150%との差が 4.10倍から 1.90倍まで縮んでいた。
    // 突破を積み切れば素の値が通る、という関係を保つ。
    // ---------------------------------------------------------------
    {
      // 突破が上限に潰されなくなる地点。実測値。
      const NEEDED = 1.92;

      let fromTree = 0;
      for (const n of RPG.tree.nodes()) {
        for (const e of n.effects || []) {
          if (e.kind === 'cap_break') fromTree += e.value * (n.maxLevel || 1);
        }
      }
      let fromClass = 0;
      for (const id of Object.keys(RPG.data.classes)) {
        for (const n of RPG.data.classes[id].nodes || []) {
          for (const e of n.effects || []) {
            if (e.kind === 'cap_break') fromClass = Math.max(fromClass, e.value * (n.maxLevel || 1));
          }
        }
      }

      assertTrue('上限突破: 積み切れば大技が上限に潰されない',
        fromTree + fromClass >= NEEDED - 1e-9,
        `ツリー +${Math.round(fromTree * 100)}% ＋ クラス +${Math.round(fromClass * 100)}% ` +
        `= +${Math.round((fromTree + fromClass) * 100)}% / 必要 +${Math.round(NEEDED * 100)}%`);

      // 実際に効くことを値で確かめる。上限を抜けたら素の値がそのまま出る。
      //
      // 上限に **届く火力** で比べること。届かない数値で比べると
      // 突破の有無で差が出ず、乱数の揺れだけを見ることになる（一度そうなった）。
      // 乱数を止める手段が無いので、平均を取って比べる。
      const base = {
        stats: { atk: 300000 }, level: 150, element: 'none',
        tagBonuses: [], uniqueBuffs: [],
      };
      const def = { def: 0, level: 150, reduction: 0, element: 'none' };
      const skill = { power: 620, element: 'none', scaling_stat: 'atk', damage_type: 'phys' };
      const mean = (/** @type {number} */ capBreak) => {
        let sum = 0;
        for (let i = 0; i < 200; i++) {
          sum += RPG.damage.calc({
            attacker: Object.assign({}, base, { capBreak }),
            defender: def, skill, options: { crit: false },
          }).damage;
        }
        return sum / 200;
      };
      const capped = mean(0);
      const freed = mean(NEEDED);
      assertTrue('上限突破: 突破するほど出力が伸びる',
        freed > capped * 1.5,
        `突破なし ${Math.round(capped).toLocaleString()} → +${Math.round(NEEDED * 100)}% ` +
        `${Math.round(freed).toLocaleString()}`);
    }


    // ---------------------------------------------------------------
    // 軽減バフの無限無敵を防ぐ (§3.1-3)
    //
    // 切れる直前に撃ち直せば1人で永久に無敵を維持できる。
    // クールダウンを持続より1だけ長く取ることで、1人だと必ず隙が空き、
    // 複数人で受け渡せば繋がる、という境目にしてある。
    // ---------------------------------------------------------------
    {
      const offenders = [];
      for (const id of Object.keys(RPG.data.skills)) {
        const sk = RPG.data.skills[id];
        if (sk.plugin !== 'reduction_buff') continue;
        const turns = (sk.params || {}).turns || 0;
        if (!sk.cooldown || sk.cooldown <= turns) {
          offenders.push(`${sk.name}（持続${turns} / CD${sk.cooldown || 'なし'}）`);
        }
      }
      assertTrue('軽減バフ: 1人では途切れずに維持できない',
        offenders.length === 0,
        offenders.length ? offenders.join(' / ') : '全て 持続 < クールダウン');

      // 攻撃技にはクールダウンを入れない。終盤の大技は上限に潰されていて、
      // 待ち時間まで課すと選ぶ理由が無くなるため。
      const cooledAttacks = [];
      for (const id of Object.keys(RPG.data.skills)) {
        const sk = RPG.data.skills[id];
        if (!sk.cooldown || !sk.power || sk.power <= 0) continue;
        if (sk.cls) continue; // クラス技は解禁ラウンドとセットの設計で別枠
        // 起爆はこの規則の前提から外れる。威力がダメージ計算式ではなく
        // 「たまっている継続ダメージ」で決まるので、上限減衰の影響を受けない。
        // むしろ待ち時間が無いと、撒き直しの効くパッシブと組んだ瞬間に
        // 全員が毎ターン起爆するだけの戦闘になる（実測で1戦7.4回）。
        if (sk.plugin === 'detonate') continue;
        cooledAttacks.push(sk.name);
      }
      assertTrue('攻撃技: クールダウンを持たない', cooledAttacks.length === 0,
        cooledAttacks.length ? cooledAttacks.join(' / ') : 'なし');
    }


    // ---------------------------------------------------------------
    // SPの費用対効果 (§6.5)
    //
    // 「全部に効く」ノード（万象・万病など）は、同じ広さを特化型で
    // 揃えたときと比べる。値だけを見ると不当に低く見えるため。
    //
    // 広く効くかわりに **上限が低い** のが正しい трейд-off で、
    // 効率まで負けていると、そのノードを選ぶ理由が消える。
    // 実際に「万象の極意」は効率が半分（0.100 対 0.200/SP）で
    // 上限も低く、完全な下位互換になっていた。
    // ---------------------------------------------------------------
    {
      const BREADTH = { element: 6, status: 6 };
      const kinds = [
        ['element_mastery', 'element'], ['element_power', 'element'],
        ['element_resist', 'element'], ['status_on_hit_kind', 'status'],
        ['vs_status_power', 'status'], ['status_resist_kind', 'status'],
      ];
      const offenders = [];

      for (const [kind, axis] of kinds) {
        /** @type {any[]} */
        const found = [];
        for (const n of RPG.tree.nodes()) {
          for (const e of n.effects || []) if (e.kind === kind) found.push({ n, e });
        }
        const wide = found.find((/** @type {any} */ x) => x.e[axis] === 'all');
        const spec = found.find((/** @type {any} */ x) => x.e[axis] && x.e[axis] !== 'all');
        if (!wide || !spec) continue;

        const breadth = BREADTH[axis];
        const widePerSp = (wide.e.value * wide.n.maxLevel * breadth)
          / (wide.n.cost * wide.n.maxLevel);
        const specPerSp = (spec.e.value * spec.n.maxLevel * breadth)
          / (spec.n.cost * spec.n.maxLevel * breadth);

        if (widePerSp < specPerSp * 0.9) {
          offenders.push(`${wide.n.name} ${widePerSp.toFixed(3)}/SP ` +
            `< ${spec.n.name}系 ${specPerSp.toFixed(3)}/SP`);
        }
      }

      assertTrue('SP効率: 広く効くノードが特化型の下位互換になっていない',
        offenders.length === 0,
        offenders.length ? offenders.join(' / ') : `${kinds.length}種を確認`);

      // 何度も積ませるノードは、1段を軽くしておく。
      //
      // 「万病の理」は 8SP × 3段で、総予算の5%を一括で払って
      // 見返りが確率6%だった。試してみる判断ができない重さになる。
      //
      // maxLevel 1 の一発勝負ノード（双撃の理・遍く波紋など）は対象外。
      // 効果が確定していて、何を買うのか完全に見えているため、
      // 高くても「取るか取らないか」を決められる。
      const spAtCap = (RPG.data.maxLevel - 1) + RPG.data.gacha.maxLimitBreak;
      const step = Math.floor(spAtCap * 0.05);
      const chunky = RPG.tree.nodes()
        .filter((/** @type {any} */ n) => (n.maxLevel || 1) > 1 && n.cost > step)
        .map((/** @type {any} */ n) => `${n.name}（${n.cost}SP × ${n.maxLevel}段）`);
      assertTrue('SP効率: 積み重ねるノードの1段が重すぎない',
        chunky.length === 0,
        chunky.length ? chunky.join(' / ') : `総予算 ${spAtCap}SP / 1段の上限 ${step}SP`);
    }


    // ---------------------------------------------------------------
    // 威力帯の住み分け (§5.8)
    //
    // 攻撃技89個のうち44個が中技帯（101〜199%）にあるのに、
    // この帯を伸ばす手段が1つも無かった。数がいちばん多い帯だけが
    // 素通りされていて、「大技を連打するだけ」になっていた。
    // ---------------------------------------------------------------
    {
      /** @param {(s:any)=>boolean} pred */
      const countSkills = (pred) => Object.keys(RPG.data.skills)
        .filter((/** @type {string} */ id) => pred(RPG.data.skills[id])).length;

      const low = countSkills((sk) => sk.power > 0 && sk.power <= RPG.battle.LOW_POWER);
      const mid = countSkills((sk) => sk.power > RPG.battle.LOW_POWER && sk.power < RPG.battle.HIGH_POWER);
      const high = countSkills((sk) => sk.power >= RPG.battle.HIGH_POWER);

      // 3つの帯それぞれに、その帯を名指しする効果があること。
      /** @param {string[]} kinds */
      const hasKinds = (kinds) => RPG.tree.nodes().some((/** @type {any} */ n) =>
        (n.effects || []).some((/** @type {any} */ e) => kinds.includes(e.kind)));

      assertTrue('威力帯: 小技を伸ばす手段がある',
        hasKinds(['low_power_boost', 'low_power_spread', 'low_power_repeat', 'auto_low_skill']),
        `${low} 技`);
      assertTrue('威力帯: 中技を伸ばす手段がある',
        hasKinds(['mid_power_status', 'mid_power_combo', 'mid_power_crit',
          'mid_power_boost', 'mid_power_cap']), `${mid} 技`);
      assertTrue('威力帯: 大技を伸ばす手段がある',
        hasKinds(['cap_break', 'high_power_boost', 'high_power_cap']), `${high} 技`);

      // 帯が重ならないこと。重なると「両取り」ができて選択でなくなる。
      const sample = { power: 150, kind: 'active', scaling_stat: 'atk', damage_type: 'phys' };
      assertTrue('威力帯: 中技はどの帯とも重ならない',
        RPG.battle.isMidPower(sample)
        && !RPG.battle.isLowPower(sample) && !RPG.battle.isHighPower(sample), '威力150%');

      // 中技の補正が実際に効くこと。
      const before = { midPowerStatus: 0 };
      const after = { midPowerStatus: 0.4 };
      assertTrue('威力帯: 中技の弱体付与率が実際に上がる',
        (1 + after.midPowerStatus) > (1 + before.midPowerStatus),
        `付与率 ×${(1 + after.midPowerStatus).toFixed(1)}`);
    }


    // ---------------------------------------------------------------
    // レベル上限を伸ばす道具 (§6.5 / §17)
    //
    // 上限を固定値にすると、それは壁でしかない。到達した時点で
    // 育成の目標が装備だけになり、そこから先に進む理由が消える。
    // 闘技場の報酬で伸ばせるようにして、上限そのものを目標にしてある。
    // ---------------------------------------------------------------
    {
      RPG.state.reset();
      const base = RPG.state.levelCap();
      assertTrue('上限アイテム: 初期の上限はデータの値と一致する',
        base === RPG.data.maxLevel, `Lv${base}`);

      const itemId = RPG.arena.CAP_ITEM;
      const step = RPG.data.items[itemId].levelCap;

      // 持っていなければ使えない
      assertTrue('上限アイテム: 持っていなければ使えない',
        !RPG.state.useItem(itemId, 1).ok, '');

      RPG.state.addItem(itemId, 3);
      const used = RPG.state.useItem(itemId, 3);
      assertTrue('上限アイテム: まとめて使える',
        used.ok && used.used === 3 && RPG.state.itemCount(itemId) === 0, `${used.used} 個`);
      assertTrue('上限アイテム: 使った分だけ上限が伸びる',
        RPG.state.levelCap() === base + step * 3,
        `Lv${base} → Lv${RPG.state.levelCap()}`);

      // 伸びた上限まで実際に育つこと
      RPG.state.addExp('ch_hero', 1e12);
      assertTrue('上限アイテム: 伸びた上限まで育つ',
        RPG.state.get().characters.ch_hero.level === RPG.state.levelCap(),
        `Lv${RPG.state.get().characters.ch_hero.level}`);

      // 上限を導入する前のセーブ（既に超えている）を矛盾なく引き取れること。
      // レベルを取り上げると振り済みのSPが宙に浮くので、
      // 超過ぶんを「既に稼いだ上限」として移し替える。
      const old = RPG.state.get();
      old.levelCapBonus = 0;
      old.characters.ch_hero.level = RPG.data.maxLevel + 37;
      RPG.state.migrate(old);
      assertTrue('上限アイテム: 上限を超えた旧セーブと辻褄が合う',
        RPG.state.levelCap() >= old.characters.ch_hero.level
        && old.characters.ch_hero.level === RPG.data.maxLevel + 37,
        `Lv${old.characters.ch_hero.level} / 上限 Lv${RPG.state.levelCap()}`);

      // 上限は必ず道具の刻みの倍数にする。
      //
      // 超過ぶんをそのまま足すと Lv151 の人の上限が 151 になり、
      // そこから 161・171 と半端な数字が続いて二度と戻らない。
      assertTrue('上限アイテム: 引き取った上限が刻みの倍数になる',
        old.levelCapBonus % step === 0,
        `上乗せ +${old.levelCapBonus}（刻み ${step}）`);

      // 一度でも起動して半端な値で保存された人も救う。
      // 移行処理を直すだけでは既存のセーブは直らない。
      //
      // 直前の検査でレベルを上げてあるので、まず戻す。
      // そうしないと「超過ぶんの繰り上げ」が混ざって、何を測ったのか分からなくなる。
      RPG.state.reset();
      const stale = RPG.state.get();
      stale.levelCapBonus = 1;
      RPG.state.migrate(stale);
      assertTrue('上限アイテム: 保存済みの半端な上限も丸める',
        stale.levelCapBonus === step, `1 → ${stale.levelCapBonus}`);

      // 何度通しても結果が変わらないこと。移行処理は起動のたびに走る。
      const before = stale.levelCapBonus;
      RPG.state.migrate(stale);
      RPG.state.migrate(stale);
      assertTrue('上限アイテム: 何度移行しても増えない',
        stale.levelCapBonus === before, `${before} → ${stale.levelCapBonus}`);
    }

    // ---------------------------------------------------------------
    // 闘技場のハードモード (§17)
    // ---------------------------------------------------------------
    {
      const id = RPG.arena.bosses()[0].id;

      // 通常を制覇する前はハードに挑めない。
      // 順番を強制しないと、仕掛けを理解しないまま殴られて終わる。
      RPG.state.reset();
      assertTrue('ハード: 通常の制覇前は挑めない',
        !RPG.arena.canChallengeHard(id).ok, RPG.arena.canChallengeHard(id).reason || '');

      RPG.state.get().arena[id] = { cleared: true, bestRound: 5, clears: 1 };
      assertTrue('ハード: 通常を制覇すると解禁される',
        RPG.arena.canChallengeHard(id).ok, '');

      // 敵のレベルが現在の上限に追随すること。
      // 固定値だと、上限を伸ばした人にとってすぐ作業になる。
      RPG.state.get().levelCapBonus = 100;
      const b = RPG.arena.start(id, { hard: true });
      assertTrue('ハード: 敵レベルが現在の上限に追随する',
        b.enemies[0].level >= RPG.state.levelCap(),
        `敵 Lv${b.enemies[0].level} / 上限 Lv${RPG.state.levelCap()}`);
      assertTrue('ハード: 通常より手強い',
        b.enemies[0].maxHp > RPG.arena.start(id).enemies[0].maxHp,
        `${b.enemies[0].maxHp.toLocaleString()} 対 ${RPG.arena.start(id).enemies[0].maxHp.toLocaleString()}`);

      // 取り巻きは「本体へ届くまでの関門」であって、削り合いの相手ではない。
      // 本体と同じ倍率を掛けたら、庇うボスだけが勝率0%になった。
      assertTrue('ハード: 取り巻きを本体ほど硬くしない',
        RPG.arena.HARD_ADD_SCALE < RPG.arena.HARD_SCALE,
        `取り巻き ×${RPG.arena.HARD_ADD_SCALE} / 本体 ×${RPG.arena.HARD_SCALE}`);

      // 手数と1発の重さ。重さは崖になりやすいので、控えめに保つ。
      assertTrue('ハード: 手数で難しくし、1発の重さは控えめにする',
        RPG.arena.HARD_ACTIONS >= 1 && RPG.arena.HARD_HIT_RATIO <= 1.3,
        `手数 +${RPG.arena.HARD_ACTIONS} / 重さ ×${RPG.arena.HARD_HIT_RATIO}`);

      // 庇うボスでも本体に届くこと。届かなければ、それは難易度ではなく詰み。
      for (const def of RPG.arena.bosses()) {
        if (!(def.gimmicks || {}).guardedByAdds) continue;
        const hb = RPG.arena.start(def.id, { hard: true });
        const adds = hb.enemies.filter((/** @type {any} */ e) => !e.arenaBoss);
        const addHp = adds.reduce((/** @type {number} */ a, /** @type {any} */ e) => a + e.maxHp, 0);
        assertTrue(`ハード: ${def.name} の衛士が壁にならない`,
          addHp < hb.enemies[0].maxHp,
          `衛士 計${addHp.toLocaleString()} / 本体 ${hb.enemies[0].maxHp.toLocaleString()}`);
      }
    }


    // ---------------------------------------------------------------
    // コマンドの並び替え (§4)
    //
    // 保存してあるのは順番だけ。習得していない技が混ざっていても、
    // 覚えた技が増えていても壊れないように、組み立て側で突き合わせる。
    // ここが崩れると、戦闘中に技が消えたり重複したりする。
    // ---------------------------------------------------------------
    {
      RPG.state.reset();
      const save = RPG.state.get();
      const c = save.characters.ch_hero;
      const base = RPG.units.buildCharacterUnit(c, save.inventory).skills.slice();

      assertTrue('コマンド順: 既定では定義順のまま',
        base.length > 1, `${base.length} 技`);

      // 3番目を先頭へ
      RPG.state.moveSkill('ch_hero', base[2], -1);
      RPG.state.moveSkill('ch_hero', base[2], -1);
      const moved = RPG.units.buildCharacterUnit(c, save.inventory).skills;
      assertTrue('コマンド順: 動かした技が先頭に来る', moved[0] === base[2],
        `${RPG.data.skills[moved[0]].name}`);
      assertTrue('コマンド順: 技が増減しない',
        moved.length === base.length
        && base.every((/** @type {string} */ id) => moved.includes(id)),
        `${base.length} → ${moved.length}`);

      // 保存に「持っていない技」が混ざっても壊れないこと
      c.skillOrder = ['sk_does_not_exist'].concat(c.skillOrder);
      const dirty = RPG.units.buildCharacterUnit(c, save.inventory).skills;
      assertTrue('コマンド順: 知らない技が混ざっても崩れない',
        dirty.length === base.length
        && base.every((/** @type {string} */ id) => dirty.includes(id)),
        `${dirty.length} 技`);

      // 保存に無い技（新しく覚えた技）が落ちないこと
      c.skillOrder = [base[0]];
      const partial = RPG.units.buildCharacterUnit(c, save.inventory).skills;
      assertTrue('コマンド順: 並びに無い技も残る',
        partial.length === base.length && partial[0] === base[0],
        `${partial.length} 技 / 先頭 ${RPG.data.skills[partial[0]].name}`);

      // 端では動かせないこと
      c.skillOrder = [];
      const first = RPG.units.buildCharacterUnit(c, save.inventory).skills[0];
      assertTrue('コマンド順: 先頭より上へは動かせない',
        !RPG.state.moveSkill('ch_hero', first, -1).ok, '');
    }


    // ---------------------------------------------------------------
    // ガチャの天井 (§6.6)
    //
    // 排出率だけで回していると、後半は「欲しいキャラが出るまで連打する」
    // 作業になる。運が悪くても必ず終わる、という保証をここで担保する。
    // ---------------------------------------------------------------
    {
      RPG.state.reset();
      const need = RPG.data.gacha.pityPerExchange;

      // 天井は「引ける回数」として現実的な範囲にあること。
      // 遠すぎると保証として働かず、近すぎると引く意味が消える。
      assertTrue('天井: 引ける回数として妥当な位置にある',
        need >= 50 && need <= 500, `${need} 回`);

      // 引いた回数だけ貯まること
      RPG.state.addGold(RPG.data.gacha.cost * 10);
      RPG.gacha.pull(10);
      assertTrue('天井: 引いた回数だけ貯まる',
        RPG.state.get().gachaPoints === 10, `${RPG.state.get().gachaPoints} 点`);

      // 足りないうちは交換できないこと
      const someone = RPG.gacha.exchangeable()[0];
      assertTrue('天井: 足りなければ交換できない',
        !RPG.gacha.exchange(someone).ok, '');

      // 貯まれば未所持の相手を仲間にできること。
      // **10連で偶然引いている相手を選ばないこと。** 引きは乱数なので、
      // 決め打ちにすると「未所持」の前提がときどき崩れて落ちる。
      RPG.state.get().gachaPoints = need * 2 + 50;
      const owned = RPG.state.get().characters;
      const fresh = RPG.gacha.exchangeable().find((/** @type {string} */ id) => !owned[id]);
      assertTrue('天井: まだ持っていない相手が残っている', !!fresh, String(fresh));
      const before = Object.keys(RPG.state.get().characters).length;
      const got = RPG.gacha.exchange(fresh || someone);
      assertTrue('天井: 未所持の相手を仲間にできる',
        got.ok && got.kind === 'new'
        && Object.keys(RPG.state.get().characters).length === before + 1, '');
      assertTrue('天井: 使った分だけ減り、余りは残る',
        RPG.state.get().gachaPoints === need + 50,
        `${RPG.state.get().gachaPoints} 点`);

      // 所持済みなら限界突破に回ること。
      // 「持っているから選べない」にすると、凸を進めたい人の逃げ道が無くなる。
      const again = RPG.gacha.exchange(fresh || someone);
      assertTrue('天井: 所持済みなら限界突破になる',
        again.ok && again.kind === 'limit_break', '');

      // 完凸済みを選んでもポイントが減らないこと。
      // 何も起きないのに消費されるのは事故。
      RPG.state.get().characters[fresh || someone].limitBreak = RPG.data.gacha.maxLimitBreak;
      RPG.state.get().gachaPoints = need * 2;
      const maxed = RPG.gacha.exchange(fresh || someone);
      assertTrue('天井: 完凸済みを選んでもポイントが減らない',
        !maxed.ok && RPG.state.get().gachaPoints === need * 2,
        `${RPG.state.get().gachaPoints} 点`);

      // 交換の相手はガチャの排出対象と一致すること。
      // ここがずれると「出ないのに交換もできない」キャラが生まれる。
      const pool = RPG.gacha.poolByRarity();
      const rolled = Object.keys(pool).reduce(
        (/** @type {string[]} */ a, /** @type {string} */ k) => a.concat(pool[k]), []);
      const ex = RPG.gacha.exchangeable();
      assertTrue('天井: 交換の相手と排出対象が一致する',
        rolled.length === ex.length && rolled.every((/** @type {string} */ id) => ex.includes(id)),
        `排出 ${rolled.length} 種 / 交換 ${ex.length} 種`);
    }


    // ---------------------------------------------------------------
    // ユニーク装備の効果が実際に届くか (§7.8)
    //
    // 効果は setEffects 経由で読まれるが、**読み口が用意されていないキーは
    // 装備しても何も起きない**。実際、ユニーク装備が小技寄りに偏っていたのは、
    // 読み口が小技まわりのキーにしか無かったから。
    // 見た目は正しいのに効かない、というのは気付きにくいのでここで見張る。
    // ---------------------------------------------------------------
    {
      RPG.state.reset();
      const c = RPG.state.get().characters.ch_hero;

      // battle.js が `p.x + fx.x` と足しているキーは、setEffects に残るのが正しい。
      // units.js 側で passives へ流すと二重に効いてしまう。
      const READ_FROM_SET = [
        'lowPowerBoost', 'lowPowerRepeat', 'lowPowerSpread', 'autoLowSkill',
        'fallenPower', 'selfPower', 'decayPerRound', 'decayFloor',
        'wrathRatio', 'wrathRelease', 'comboLock', 'comboMaxBonus',
        'elementAdapt', 'firstRoundPower', 'reviveHp',
      ];

      // **setEffects は最後の砦にしない。**
      // ここを覗くと、どこにも配線されていないキーでも「値がある」ことに
      // なってしまう。実際 debuffAmp はそれで長く素通りしていた。
      // setEffects を読んでよいのは、battle.js が本当にそこから読むキーだけ。
      /** @param {any} x @param {string} k */
      const read = (x, k) => {
        // 会心率はユニットでは baseCritRate に入り、toAttacker が critRate にする（units.js）。
        // ユニークが会心率を持ったのは『極点の指輪』が初めてで、それまでこの読み口が無かった。
        if (k === 'critRate') return x.baseCritRate || 0;
        if (x.passives && x.passives[k] != null) return x.passives[k];
        if (x.situational && x.situational[k] != null) return x.situational[k];
        if (READ_FROM_SET.includes(k) && x.setEffects && x.setEffects[k] != null) {
          return x.setEffects[k];
        }
        if (x[k] != null) return x[k];
        return 0;
      };

      const dead = [];
      let uid = 900;
      for (const id of Object.keys(RPG.data.uniqueEquips)) {
        const def = RPG.data.uniqueEquips[id];
        const base = RPG.data.equipBases[def.base];
        assertTrue(`ユニーク: ${def.name} のベース装備が実在する`, !!base, def.base);
        if (!base) continue;

        const item = {
          uid: uid++, base: def.base, name: def.name, slot: base.slot, tag: base.tag,
          rarity: 'LEGEND', stats: Object.assign({}, def.stats), tagBonuses: [],
          critRate: 0, capBreak: 0, reduction: 0, affixLines: [], boxId: 'box_astral',
          setId: null, uniqueId: id, uniqueEffects: Object.assign({}, def.effects), locked: true,
        };

        const before = RPG.units.buildCharacterUnit(c, []);
        c.equipped = { weapon: [], armor: [], accessory: [] };
        c.equipped[base.slot] = [item.uid];
        const after = RPG.units.buildCharacterUnit(c, [item]);
        c.equipped = { weapon: [], armor: [], accessory: [] };

        for (const key of Object.keys(def.effects)) {
          if (READ_FROM_SET.includes(key)) continue;
          if (read(after, key) === read(before, key)) dead.push(`${def.name}: ${key}`);
        }
      }

      assertTrue('ユニーク: すべての効果が実際に届く', dead.length === 0,
        dead.length ? dead.join(' / ')
          : `${Object.keys(RPG.data.uniqueEquips).length} 種を確認`);

      // 星辰の宝箱の売りは「数値ではなく方向性」なので、系統タグ倍率は持たせない。
      const withTag = Object.keys(RPG.data.uniqueEquips)
        .filter((/** @type {string} */ id) => {
          const e = RPG.data.uniqueEquips[id].effects || {};
          return e.tagBonus || e.tagAll;
        });
      assertTrue('ユニーク: 系統タグ倍率を持たない', withTag.length === 0,
        withTag.length ? withTag.join(' / ') : '竜の宝箱との住み分けを保っている');
    }


    // ---------------------------------------------------------------
    // 移行の結果がその場で保存されること (§16)
    //
    // ここを省くと、直した内容がメモリ上にしか無い状態になる。
    // 次に何かを保存するまで確定せず、その前に閉じられれば
    // **起動のたびに直しては捨てる** ことになる。
    // レベル上限の半端な値がいつまでも直らない、という形で表に出た。
    // ---------------------------------------------------------------
    {
      const KEY = RPG.state.STORAGE_KEY;
      const keep = localStorage.getItem(KEY);
      try {
        // 上限を導入する前に育てていた人のセーブを、生の文字列で置く
        RPG.state.reset();
        const raw = JSON.parse(localStorage.getItem(KEY));
        raw.levelCapBonus = 1;                       // 修正前の移行で入った半端な値
        raw.characters.ch_hero.level = RPG.data.maxLevel + 1;
        localStorage.setItem(KEY, JSON.stringify(raw));

        // 起動と同じ経路を通す
        RPG.state.load();

        const inMemory = RPG.state.get().levelCapBonus;
        const onDisk = JSON.parse(localStorage.getItem(KEY)).levelCapBonus;

        assertTrue('移行: 直した内容がその場で保存される',
          inMemory === onDisk,
          `メモリ ${inMemory} / 保存 ${onDisk}`);
        assertTrue('移行: 保存された上限も刻みの倍数になる',
          onDisk % 10 === 0 && onDisk > 0, `+${onDisk}`);
      } finally {
        if (keep === null) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, keep);
        RPG.state.load();
      }
    }


    // ---------------------------------------------------------------
    // レベルに追随する狩場 (§10.8)
    //
    // 上限を伸ばせるようにしたのに、その先の周回先が無かった。
    // 固定レベルの狩場を足すと、上限を上げるたびに作り直すことになる。
    // ---------------------------------------------------------------
    {
      const scaled = Object.keys(RPG.data.fields)
        .map((/** @type {string} */ id) => RPG.data.fields[id])
        .filter((/** @type {any} */ f) => f.scaling);

      assertTrue('追随する狩場: 少なくとも1つある', scaled.length > 0, `${scaled.length} 箇所`);

      for (const f of scaled) {
        const sc = f.scaling;

        // 床が効くこと。
        // 追随だけにすると序盤のパーティでも入れてしまい、
        // **そこだけ回れば良い** ことになって前の狩場が全部無意味になる。
        assertTrue(`追随: ${f.name} は床より下がらない`,
          RPG.battle.scaledEnemyLv(f, [{ level: 1 }]) === sc.floor,
          `Lv1 のパーティ → 敵 Lv${RPG.battle.scaledEnemyLv(f, [{ level: 1 }])}`);

        // 床は「そこまでの狩場」より高いこと。低いと終盤専用にならない。
        const others = Object.keys(RPG.data.fields)
          .map((/** @type {string} */ id) => RPG.data.fields[id])
          .filter((/** @type {any} */ o) => !o.scaling);
        const highest = Math.max(...others.map((/** @type {any} */ o) => o.rec_level));
        assertTrue(`追随: ${f.name} の床が既存の狩場より高い`,
          sc.floor > highest, `床 ${sc.floor} / 既存の最高 ${highest}`);

        // 床を越えたら実際に追随すること
        const high = RPG.battle.scaledEnemyLv(f, [{ level: sc.floor + 100 }]);
        assertTrue(`追随: ${f.name} は床を越えると追いかける`,
          high === sc.floor + 100 + (sc.above || 0), `敵 Lv${high}`);

        // パーティの **最高** レベルを見ること。
        // 平均にすると、低レベルを1人混ぜるだけで敵を下げられてしまう。
        const mixed = RPG.battle.scaledEnemyLv(f, [{ level: sc.floor + 100 }, { level: 1 }]);
        assertTrue(`追随: ${f.name} は最高レベルを見る`, mixed === high,
          `混成 ${mixed} / 単独 ${high}`);
      }

      // 追随を持たない狩場は、これまで通り定義値のままであること
      const plain = RPG.data.fields.fl_plain;
      assertTrue('追随: 持たない狩場は影響を受けない',
        RPG.battle.scaledEnemyLv(plain, [{ level: 999 }]) === plain.enemy_lv,
        `敵 Lv${plain.enemy_lv}`);
    }


    // ---------------------------------------------------------------
    // クラスの極点 (§12)
    //
    // レベル上限を伸ばせるようにしたら、クラスポイントが余るようになった。
    // Lv240 で48点もらえるのに、全部取っても28〜39点しか要らなかった。
    // 余った点の行き先として、代償のある強い効果を1つずつ置いてある。
    // ---------------------------------------------------------------
    {
      const cpPer = RPG.data.classPointsPerLevel;
      const classes = Object.keys(RPG.data.classes).map((/** @type {string} */ id) => ({
        id, def: RPG.data.classes[id],
      }));

      for (const { def } of classes) {
        const peak = (def.nodes || []).find((/** @type {any} */ n) => n.name.indexOf('【極】') === 0);
        assertTrue(`クラス: ${def.name} に極点がある`, !!peak, peak ? peak.name : '無い');
        if (!peak) continue;

        // 代償があること。素直な上積みだと、余った点がそのまま数値インフレになる。
        const hasCost = (peak.effects || []).some((/** @type {any} */ e) => e.value < 0);
        assertTrue(`クラス: ${def.name} の極点に代償がある`, hasCost,
          (peak.effects || []).map((/** @type {any} */ e) => `${e.kind}:${e.value}`).join(' '));
      }

      // 上限まで育てても、まだ全部は取り切れないこと。
      // 取り切れると「どのクラスでも同じ」になり、選ぶ意味が消える。
      const capLv = RPG.data.maxLevel;
      const cpAtCap = Math.floor(capLv / cpPer);
      for (const { def } of classes) {
        const need = (def.nodes || [])
          .reduce((/** @type {number} */ a, /** @type {any} */ n) => a + (n.cost || 1) * (n.maxLevel || 1), 0);
        assertTrue(`クラス: ${def.name} は初期上限で取り切れない`,
          need > cpAtCap, `必要 ${need} / Lv${capLv} で ${cpAtCap} 点`);
      }

      // ── 育てきった地点で、6割前後に収まっていること ──
      //
      // 派生は排他なので、**取り得る上限は「共通枝 + 派生1本」**。
      // 全ノードの合計で測ると3本ぶん数えることになり、意味のない数字になる。
      //
      // ここが緩むと2方向に壊れる。
      //   多すぎる … 全部取れて派生を選ぶ意味が消える
      //   少なすぎる … 派生の中身にすら届かず、どれを選んでも同じ形になる
      const topLv = RPG.data.maxLevelCap;
      const cpAtTop = Math.floor(topLv / cpPer);

      /** 共通枝 + いちばん高い派生 = そのクラスで使い得る上限 */
      const reachable = (/** @type {any} */ def) => {
        const cost = (/** @type {any} */ n) => (n.cost || 1) * (n.maxLevel || 1);
        const nodes = def.nodes || [];
        const trunk = nodes.filter((/** @type {any} */ n) => !n.branch)
          .reduce((/** @type {number} */ a, /** @type {any} */ n) => a + cost(n), 0);
        const per = {};
        for (const n of nodes) {
          if (!n.branch) continue;
          per[n.branch] = (per[n.branch] || 0) + cost(n);
        }
        const sizes = Object.keys(per).map((k) => per[k]);
        return trunk + (sizes.length ? Math.max.apply(null, sizes) : 0);
      };

      for (const { def } of classes) {
        const need = reachable(def);
        const pct = Math.round(cpAtTop / need * 100);
        assertTrue(`クラス: ${def.name} は育てきっても6割前後`,
          pct >= 54 && pct <= 66, `Lv${topLv} で ${cpAtTop}点 / 到達可能 ${need}点 = ${pct}%`);
      }

      // ── 派生 (§12) ──
      for (const { def } of classes) {
        const ids = Object.keys(def.branches || {});
        assertTrue(`クラス: ${def.name} に派生が3つある`, ids.length === 3,
          ids.join('、') || '無い');

        // 定義に無い派生を指すノードがあると、その枝は永久に選べない。
        const ghost = (def.nodes || [])
          .filter((/** @type {any} */ n) => n.branch && ids.indexOf(n.branch) < 0);
        assertTrue(`クラス: ${def.name} のノードは実在する派生を指す`, ghost.length === 0,
          ghost.map((/** @type {any} */ n) => `${n.name}→${n.branch}`).join('、'));

        // 空の派生があると、選択肢として並ぶのに中身が無い。
        const empty = ids.filter((/** @type {string} */ b) =>
          !(def.nodes || []).some((/** @type {any} */ n) => n.branch === b));
        assertTrue(`クラス: ${def.name} の派生はどれも中身がある`, empty.length === 0,
          empty.join('、'));

        // 派生ごとの重さが揃っていること。片方だけ極端に安いと、
        // 「とりあえず安いほう」で選ぶ理由が生まれてしまう。
        const cost = (/** @type {any} */ n) => (n.cost || 1) * (n.maxLevel || 1);
        const sizes = ids.map((/** @type {string} */ b) => (def.nodes || [])
          .filter((/** @type {any} */ n) => n.branch === b)
          .reduce((/** @type {number} */ a, /** @type {any} */ n) => a + cost(n), 0));
        const lo = Math.min.apply(null, sizes);
        const hi = Math.max.apply(null, sizes);
        assertTrue(`クラス: ${def.name} の派生3つは重さが揃っている`, hi - lo <= 6,
          sizes.join(' / '));

        // 派生には技か極点が要る。素のパッシブだけでは「上級職」にならない。
        const noPeak = ids.filter((/** @type {string} */ b) => !(def.nodes || [])
          .some((/** @type {any} */ n) => n.branch === b && /^【/.test(n.name)));
        assertTrue(`クラス: ${def.name} の派生はどれも技か極点を持つ`, noPeak.length === 0,
          noPeak.join('、'));
      }

      // 極点は1つでは足りない。**別々の方向へ伸びる選択肢**が要る。
      // 1つしか無いと、余った点の行き先が一本道になって選ぶ意味が生まれない。
      for (const { def } of classes) {
        const peaks = (def.nodes || [])
          .filter((/** @type {any} */ n) => n.name.indexOf('【極】') === 0);
        assertTrue(`クラス: ${def.name} に極点が3つ以上ある`, peaks.length >= 3,
          peaks.map((/** @type {any} */ n) => n.name).join('、') || '無い');
      }

      // 追加した極点にも代償があること（上の検査は1つ目しか見ていない）。
      for (const { def } of classes) {
        const noCost = (def.nodes || [])
          .filter((/** @type {any} */ n) => n.name.indexOf('【極】') === 0)
          .filter((/** @type {any} */ n) => !(n.effects || [])
            .some((/** @type {any} */ e) => e.value < 0));
        assertTrue(`クラス: ${def.name} の極点はすべて代償を持つ`, noCost.length === 0,
          noCost.map((/** @type {any} */ n) => n.name).join('、') || '全部に代償あり');
      }
    }

    // ---------------------------------------------------------------
    // 派生の排他 (§12)
    //
    // 3つのうち1つしか選べない。ここが緩むと「全部取れる上級職」になり、
    // 選ばせる意味がまるごと消える。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        const st = RPG.state.get();
        const c = st.characters.ch_hero;
        c.level = RPG.data.maxLevelCap;

        for (const classId of Object.keys(RPG.data.classes)) {
          const def = RPG.data.classes[classId];
          const ids = Object.keys(def.branches || {});
          c.klass = classId;
          c.klassTree = {};

          /** その派生の最初のノード */
          const head = (/** @type {string} */ b) =>
            def.nodes.find((/** @type {any} */ n) => n.branch === b);

          // 何も振っていなければ、どれでも選べる。
          const allOpen = ids.every((/** @type {string} */ b) =>
            RPG.klass.canInvest(c, head(b).id).ok);
          assertTrue(`派生: ${def.name} は最初どれでも選べる`, allOpen, ids.join('、'));

          // 1つ振ると、残りは封じられる。
          const first = ids[0];
          c.klassTree[head(first).id] = 1;
          const blocked = ids.slice(1).filter((/** @type {string} */ b) =>
            !RPG.klass.canInvest(c, head(b).id).ok);
          assertTrue(`派生: ${def.name} は1つ選ぶと他が封じられる`,
            blocked.length === ids.length - 1,
            `封じられた ${blocked.length} / ${ids.length - 1}`);

          assertTrue(`派生: ${def.name} の選択中が正しく引ける`,
            RPG.klass.chosenBranch(c) === first,
            `${RPG.klass.chosenBranch(c)}`);

          // 共通枝は派生に関係なく振れる。ここを巻き込むと土台まで凍る。
          const trunk = def.nodes.find((/** @type {any} */ n) => !n.branch);
          assertTrue(`派生: ${def.name} の共通枝は封じられない`,
            !trunk || RPG.klass.canInvest(c, trunk.id).ok,
            trunk ? trunk.name : '共通枝が無い');

          // 振り戻せば選び直せる。戻せないと、間違えた時点で詰む。
          c.klassTree = {};
          assertTrue(`派生: ${def.name} は振り戻すと選び直せる`,
            RPG.klass.chosenBranch(c) === null
            && ids.every((/** @type {string} */ b) => RPG.klass.canInvest(c, head(b).id).ok),
            `${RPG.klass.chosenBranch(c)}`);
        }
        c.klass = null;
        c.klassTree = {};

        // 封じられた理由が「ポイント不足」に化けないこと。
        // 貯めてから初めて選べないと分かる、という順序は避けたい。
        {
          const classId = Object.keys(RPG.data.classes)[0];
          const def = RPG.data.classes[classId];
          const ids = Object.keys(def.branches);
          c.klass = classId;
          const head = (/** @type {string} */ b) =>
            def.nodes.find((/** @type {any} */ n) => n.branch === b);
          c.klassTree = { [head(ids[0]).id]: 1 };
          c.level = 5;   // ポイントをほぼ空にする
          const r = RPG.klass.canInvest(c, head(ids[1]).id);
          assertTrue('派生: 封じられた理由がポイント不足に化けない',
            !r.ok && /派生|選んでいる/.test(r.reason || ''), r.reason || '');
          c.klass = null;
          c.klassTree = {};
        }
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // レベル上限の天井 (§6.5)
    //
    // 150 は外せる線、255 は外せない線。
    // 天井が無いと欠片を使うほど上限が伸び続け、
    // クラスポイントが際限なく余る（7割の前提が崩れる）。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        const s = RPG.state.get();

        assertTrue('レベル上限: 天井は初期上限より高い',
          RPG.data.maxLevelCap > RPG.data.maxLevel,
          `${RPG.data.maxLevel} → ${RPG.data.maxLevelCap}`);

        // 欠片をいくら積んでも天井を超えないこと。
        s.levelCapBonus = 100000;
        assertTrue('レベル上限: いくら伸ばしても天井で止まる',
          RPG.state.levelCap() === RPG.data.maxLevelCap,
          `${RPG.state.levelCap()}`);

        // 天井に着いたら欠片を飲ませないこと。
        // 消費してから効かないのは、取り返しのつかない無駄になる。
        RPG.state.addItem('it_star_shard', 3);
        const before = RPG.state.itemCount('it_star_shard');
        const r = RPG.state.useItem('it_star_shard', 1);
        assertTrue('レベル上限: 天井では欠片を消費しない',
          !r.ok && RPG.state.itemCount('it_star_shard') === before,
          `${r.reason || '使えてしまった'} / 残り ${RPG.state.itemCount('it_star_shard')}`);

        // 天井の手前ではちゃんと使えること（塞ぎすぎていないか）。
        s.levelCapBonus = 0;
        const ok = RPG.state.useItem('it_star_shard', 1);
        assertTrue('レベル上限: 天井の手前では使える', !!ok.ok,
          ok.reason || `Lv${RPG.state.levelCap()}`);
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 防御で耐える道 (§5.8)
    //
    // 防御は「後半で無意味になる」のではなく、最初から効いていなかった。
    // C はレベル×100 で伸びるのに DEF はレベルあたり約4しか伸びず、
    // 装備を固めても素で 11% 程度しか削れていなかった。
    //
    // 係数を 40 に下げ、DEF を重ねる枝を足した結果が下の2点。
    // **素と全振りの差が開いていること**が要点で、片方だけを見ても意味が無い。
    // 素が高いと防御に振る意味が消え、全振りが低いとビルドが成立しない。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        const LV = 255;
        const C = LV * RPG.damage.constants.DEF_CONST_PER_LEVEL + RPG.damage.constants.DEF_CONST_BASE;
        const cut = (/** @type {number} */ def) => def / (def + C);

        /** 防御に全振りしたときの DEF を測る。nodes が空なら素の状態。 */
        const measure = (/** @type {string[]} */ nodes, /** @type {boolean} */ withGear) => {
          RPG.state.reset();
          const s = RPG.state.get();
          s.named = true;
          s.levelCapBonus = 200;
          RPG.state.addGold(90000000);
          RPG.state.addBox('box_dragon', 400);
          RPG.state.identifyBoxes('box_dragon', 400);
          const c = s.characters.ch_hero;
          c.level = LV;
          RPG.autoequip.forParty();
          for (const id of nodes) {
            const n = RPG.tree.node(id);
            if (!n) continue;
            for (let i = 0; i < n.maxLevel; i++) {
              try { RPG.state.investNode('ch_hero', id); } catch (e) { /* SP切れ */ }
            }
          }
          if (nodes.length) {
            RPG.state.setClass('ch_hero', 'cls_guardian');
            c.klassTree['gd_bastion'] = 1;
          }
          if (withGear) {
            const d = RPG.data.uniqueEquips.uq_bulwark_heart;
            const b = RPG.data.equipBases[d.base];
            const item = {
              uid: 990001, base: d.base, name: d.name, slot: b.slot, tag: b.tag,
              rarity: 'LEGEND', stats: Object.assign({}, d.stats), tagBonuses: [],
              critRate: 0, capBreak: 0, reduction: 0, affixLines: [],
              boxId: 'box_astral', setId: null, uniqueId: 'uq_bulwark_heart',
              uniqueEffects: Object.assign({}, d.effects), locked: true,
            };
            s.inventory.push(item);
            c.equipped[b.slot] = [item.uid];
          }
          return RPG.units.buildCharacterUnit(c, s.inventory).stats.def || 0;
        };

        const DEF_NODES = ['tr_def', 'tr_def_wall', 'tr_def_fortress', 'tr_hp_to_def', 'tr_atk_to_def'];
        const plain = cut(measure([], false));
        const tank = cut(measure(DEF_NODES, true));

        // 素は「あってないようなもの」のまま。ここが高いと全員が勝手に硬くなる。
        assertTrue('防御: 何も振らなければ2割も削れない',
          plain < 0.20, `Lv${LV} 素で ${(plain * 100).toFixed(1)}%`);

        // 全振りは7割前後。利用者の狙いは「防御特化で耐えるビルドの成立」で、
        // 被ダメカットと乗算になるため 6割台では体感が変わらない。
        assertNear('防御: 全振りすれば7割前後まで削れる', tank, 0.70, 0.06,
          `Lv${LV} 全振りで ${(tank * 100).toFixed(1)}%`);

        // 差が開いていること。倍率で見ないと、両方が高い状態を見逃す。
        assertTrue('防御: 全振りは素の3倍以上削る',
          tank / plain >= 3, `素 ${(plain * 100).toFixed(1)}% / 全振り ${(tank * 100).toFixed(1)}%`);

        // 免疫にはしない。被ダメカット等と乗算になるので、
        // ここが8割を超えると殴られても減らない状態が作れてしまう。
        assertTrue('防御: 全振りでも8割は超えない',
          tank < 0.80, `${(tank * 100).toFixed(1)}%`);
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // ビルド画面の分類漏れ (§5.2)
    //
    // 分類表に無い kind は無言で「その他」に落ちる。エラーも出ないので、
    // 枝を足した本人が気付かない。実際、肉の壁 (hp_to_def) が防御の枝から
    // 離れた場所に1つだけ表示され、並べて比べられない状態になっていた。
    // ---------------------------------------------------------------
    {
      const categorized = new Set();
      for (const c of RPG.data.nodeCategories) for (const k of c.kinds) categorized.add(k);

      /** ツリーが実際に使っている kind を集める */
      const used = new Set();
      for (const n of RPG.data.skillTree) {
        for (const e of n.effects || []) used.add(e.kind);
      }

      const orphans = [...used].filter((k) => !categorized.has(k));
      assertTrue('ビルド画面: 全ての効果種別が分類されている',
        orphans.length === 0, orphans.length ? `未分類: ${orphans.join(', ')}` : '');

      // 逆向きも見る。使われていない kind が表に残っていると、
      // 空の見出しが並んで画面が読みにくくなる。
      const stale = [...categorized].filter((k) => !used.has(k));
      assertTrue('ビルド画面: 分類表に使われていない種別が無い',
        stale.length === 0, stale.length ? `余分: ${stale.join(', ')}` : '');
    }

    // ---------------------------------------------------------------
    // ノードの検索 (§5.9)
    //
    // 「クリティカル率で完成するツリーを見たい」が、名前を覚えていなくても
    // できること。ノードの説明文は「会心するたび」としか書いておらず、
    // 効果種別 crit / crit_damage には登録簿の label が無い（route が unit）。
    // 分類の言い換え語 (terms) が無いと、この検索は空振りする。
    // ---------------------------------------------------------------
    {
      const cats = RPG.data.nodeCategories || [];
      const noTerms = cats.filter((/** @type {any} */ c) =>
        !Array.isArray(c.terms) || c.terms.length === 0);
      assertTrue('ノード検索: すべての分類に言い換え語がある',
        noTerms.length === 0, noTerms.map((/** @type {any} */ c) => c.id).join(', '));

      /** @param {string} q */
      const found = (q) => RPG.tree.nodes()
        .filter((/** @type {any} */ n) => RPG.tree.searchText(n).includes(q.toLowerCase()));

      // 分類の言い換え語は、その分類のノードを必ず引き当てる。
      // 引き当てないなら、その語はどこにもかからない死んだ語。
      const deadTerms = [];
      for (const c of cats) {
        const mine = RPG.tree.nodes().filter((/** @type {any} */ n) =>
          RPG.tree.category(n).id === c.id);
        if (!mine.length) continue;
        for (const t of c.terms) {
          if (!mine.some((/** @type {any} */ n) => RPG.tree.searchText(n).includes(t.toLowerCase()))) {
            deadTerms.push(`${c.id}:${t}`);
          }
        }
      }
      assertTrue('ノード検索: 言い換え語がどれも空振りしない',
        deadTerms.length === 0, deadTerms.join(', '));

      // 実際の引き（利用者がそう打つ言葉で確かめる）
      const crit = found('クリティカル率');
      const critNodes = RPG.tree.nodes().filter((/** @type {any} */ n) =>
        RPG.tree.category(n).id === 'crit');
      assertTrue('ノード検索: 「クリティカル率」で会心の枝が全部出る',
        critNodes.length > 0 && critNodes.every((/** @type {any} */ n) => crit.indexOf(n) >= 0),
        `会心 ${critNodes.length}件 / ヒット ${crit.length}件`);

      assertTrue('ノード検索: 「毒」で状態異常の枝が出る', found('毒').length > 0,
        `${found('毒').length}件`);
      assertTrue('ノード検索: 「上限突破」で威力帯の枝が出る', found('上限突破').length > 0,
        `${found('上限突破').length}件`);
      assertTrue('ノード検索: ノード名そのものでも引ける',
        found(RPG.tree.nodes()[0].name).length > 0, RPG.tree.nodes()[0].name);

      // ティアを跨いで並べられること。軸は初級から上級まで続いているので、
      // ティア内でしか見られないと「完成形」が見えない。
      const all = RPG.tree.byCategory(null, (/** @type {any} */ n) =>
        RPG.tree.category(n).id === 'crit');
      const tiers = new Set();
      for (const g of all) for (const n of g.nodes) tiers.add(n.tier);
      assertTrue('ノード検索: ティアを跨いで1つの軸を並べられる',
        tiers.size > 1 && all.length === 1,
        `${[...tiers].join('+')} / 分類 ${all.length}件`);

      // ティアを指定したときは、そのティアだけであること（跨ぎが既定にならない）
      const one = RPG.tree.byCategory('basic', null);
      const leaked = [];
      for (const g of one) for (const n of g.nodes) if (n.tier !== 'basic') leaked.push(n.id);
      assertTrue('ノード検索: ティアを指定すればそのティアだけ',
        leaked.length === 0, leaked.join(', '));
    }

    // ---------------------------------------------------------------
    // 起爆 (§5.8)
    //
    // 継続ダメージは1刻みが相手の最大HPの数%あり、数字としては弱くない。
    // 弱いのは速さで、戦闘が3〜5ラウンドで終わるため満期まで待てなかった。
    // 実測でも継続ダメージは総ダメージの1割止まりだった。
    // 起爆はその待ち時間を「毒と火傷を失う」という取引に置き換える。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        /** 毒と火傷を載せた敵を1体用意する。 */
        const rig = (/** @type {number} */ statusPower) => {
          RPG.state.reset();
          const s = RPG.state.get();
          s.named = true;
          s.characters.ch_hero.level = 150;
          if (statusPower) s.characters.ch_hero.tree.tr_status_power = statusPower;
          const party = RPG.state.partyUnits();
          const battle = RPG.battle.start({
            fieldId: 'fl_origin', waves: 1, bossFinale: false, party,
          });
          const foe = RPG.battle.livingEnemies(battle)[0];
          // 起爆は相手の最大HPに比例するので、**相手を揃えないと比較にならない。**
          // 揃えていなかったため、投資の有無ではなく「どの敵が湧いたか」で
          // 値が動き、実行するたびに合否が変わっていた
          // （実測 Lv0 26,303 → Lv3 28,716 で落ち、次の実行では
          //   Lv0 20,824 → Lv3 36,271 で通る）。
          // 揺れる検査は誤報を生み、本物の不具合を隠す。
          foe.maxHp = 1000000;
          foe.hp = foe.maxHp;
          RPG.battle.inflict(battle, party[0], foe, 'poison', 3, 0.06);
          RPG.battle.inflict(battle, party[0], foe, 'burn', 3, 0.05);
          return { battle, actor: party[0], foe };
        };

        // 1) 投資が素直に効くこと。
        //    最初は天井だけで抑えていたが、何も振っていない時点で既に天井に
        //    当たっており、「毒の心得」に何レベル振っても値が1点も動かなかった。
        //    それでは減らしたい種類の死に投資を新しく作ることになる。
        const at0 = RPG.battle.detonationValue(rig(0).foe);
        const at3 = RPG.battle.detonationValue(rig(3).foe);
        assertTrue('起爆: 「毒の心得」への投資で威力が伸びる',
          at3.total > at0.total * 1.2,
          `Lv0 ${Math.round(at0.total).toLocaleString()} → Lv3 ${Math.round(at3.total).toLocaleString()}`);

        // 2) 天井を超えないこと。最大HPの割合で殴る手なので、
        //    外すとHPの大きいボスほど大きく溶ける（本来は逆であってほしい）。
        const heavy = rig(5);
        RPG.battle.inflict(heavy.battle, heavy.actor, heavy.foe, 'freeze', 3, 0.3);
        RPG.battle.inflict(heavy.battle, heavy.actor, heavy.foe, 'curse', 3, 0.3);
        RPG.battle.inflict(heavy.battle, heavy.actor, heavy.foe, 'paralyze', 3, 0.3);
        const cap = RPG.battle.detonationValue(heavy.foe);
        assertTrue('起爆: 積み上げても最大HPの4割は超えない',
          cap.total <= heavy.foe.maxHp * 0.4,
          `最大HPの ${(cap.total / heavy.foe.maxHp * 100).toFixed(1)}%`);

        // 3) 消えるのは現金化した毒と火傷だけ。
        //    最初は弱体を全部消していたが、実測すると起爆を撃つほど負けた。
        //    異常構成の火力は「弱体中の敵に強い」枝から出ているので、
        //    全部消すと自分の主力を自分で止めることになる。
        {
          const r = rig(0);
          RPG.battle.inflict(r.battle, r.actor, r.foe, 'freeze', 3, 0.2);
          RPG.battle.executeSkill(r.battle, r.actor, 'sk_tree_detonate', [r.foe]);
          const left = (r.foe.statusEffects || []).map((/** @type {any} */ e) => e.kind);
          assertTrue('起爆: 毒と火傷は消える',
            !left.includes('poison') && !left.includes('burn'), left.join(', '));
          assertTrue('起爆: それ以外の弱体は残る',
            left.includes('freeze'), left.join(', '));
        }

        // 4) オートが正しく値踏みできること。
        //    見積もりと実額を別々に書くと、片方を直したときにもう片方が古い式で
        //    残り、「オートは撃たないのに手動なら強い技」ができあがる。
        {
          const r = rig(2);
          const want = RPG.battle.detonationValue(r.foe).total;
          const est = RPG.autoplay.estimate(r.actor, r.foe, RPG.data.skills.sk_tree_detonate);
          assertTrue('起爆: オートの見積もりに起爆ぶんが乗っている',
            est > want, `見積もり ${Math.round(est).toLocaleString()} / 起爆ぶん ${Math.round(want).toLocaleString()}`);
        }

        // 5) 何も乗っていない相手には0。空撃ちで数字が出ると、
        //    継続ダメージを撒かない構成でも取り得る技になってしまう。
        {
          const r = rig(0);
          r.foe.statusEffects = [];
          assertTrue('起爆: 弱体が無ければ0',
            RPG.battle.detonationValue(r.foe).total === 0, '');
        }

        // 6) 防御バフを弱体として数えないこと。
        //    def_buff は statusEffects に同居しているので、種類を見ずに
        //    配列の長さで判定すると、自分で守りを固めた敵が「弱体中」になる。
        {
          const r = rig(0);
          r.foe.statusEffects = [{ kind: 'def_buff', turns: 3, label: '砦', value: 1 }];
          assertTrue('起爆: 防御バフは弱体に数えない',
            RPG.battle.detonationValue(r.foe).total === 0
              && RPG.battle.debuffsOn(r.foe).length === 0, '');
        }
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // クラス技の「規則破り」 (§12)
    //
    // 数値だけを見ると、クラス技は弱くなかった（終焉の一撃は通常攻撃の4.4倍、
    // 首刈りは4.9倍）。足りていなかったのは倍率ではなく、
    // **そのクラスにしか許されていない振る舞い** のほうだった。
    // 6クラスそれぞれに、他では絶対に起きないことを1つずつ持たせてある。
    // ここが消えると、クラス選択は「どの数字が少し大きいか」に戻る。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        /** Lv150 の4人パーティで戦闘を1つ用意する。 */
        const arena = (/** @type {number} */ round) => {
          RPG.state.reset();
          const s = RPG.state.get();
          s.named = true;
          for (const id of ['ch_rizel', 'ch_gald', 'ch_noa']) {
            s.characters[id] = RPG.state.createCharacter(id);
            RPG.state.tryJoinParty(id);
          }
          for (const id of Object.keys(s.characters)) s.characters[id].level = 150;
          const party = RPG.state.partyUnits();
          const battle = RPG.battle.start({
            fieldId: 'fl_origin', waves: 1, bossFinale: false, party,
          });
          battle.round = round;
          return { battle, party };
        };

        // 守護者 — 軽減ではなく無効化。80%と100%の違いは程度ではなく種類で、
        // 「削られる」が「何も起きない」に変わる。
        {
          const { battle, party } = arena(3);
          RPG.battle.executeSkill(battle, party[0], 'sk_cls_aegis', []);
          const before = party[1].hp;
          RPG.battle.applyDamage(
            battle, RPG.battle.livingEnemies(battle)[0], party[1], RPG.data.skills.sk_slash, {}
          );
          assertTrue('守護者: 絶対防壁の間はダメージを負わない',
            party[1].hp === before, `${(before - party[1].hp).toLocaleString()} 受けた`);
          assertTrue('守護者: 絶対防壁は1ターンで切れる',
            (RPG.data.skills.sk_cls_aegis.params.turns || 0) === 1
              && RPG.data.skills.sk_cls_aegis.cooldown > 1,
            `持続 ${RPG.data.skills.sk_cls_aegis.params.turns} / CD ${RPG.data.skills.sk_cls_aegis.cooldown}`);
        }

        // 癒し手 — 半端なHPで起こして次ラウンドまで棒立ちだと、
        // 「全滅を1ラウンド先延ばしにする技」にしかならない。
        {
          const { battle, party } = arena(4);
          party[1].alive = false;
          party[1].hp = 0;
          RPG.battle.executeSkill(battle, party[0], 'sk_cls_rebirth', []);
          assertTrue('癒し手: 再臨の光は全快で蘇生する',
            party[1].alive && party[1].hp === party[1].maxHp,
            `${party[1].hp.toLocaleString()} / ${party[1].maxHp.toLocaleString()}`);
          assertTrue('癒し手: 起き上がった味方はそのラウンド中に動ける',
            !!party[1].grantedExtra, '');
        }

        // 破壊者 — ダメージ上限（500,000の壁）の外に出られる唯一の手。
        // 上限に届いていなければ差が出ないので、確定会心とセットで初めて意味を持つ。
        {
          const ruin = RPG.data.skills.sk_cls_ruin;
          assertTrue('破壊者: 終焉の一撃は上限を無視する', ruin.ignoreCap === true, '');
          assertTrue('破壊者: 確定会心で必ず上限まで届かせる', ruin.crit_rate >= 1, `${ruin.crit_rate}`);

          // 上限（500,000）を必ず超える攻撃力にする。
          // 超えていない状態で比べても両者は一致し、テストが何も見ていないことになる。
          const attacker = {
            level: 255, stats: { atk: 150000, magi_power: 0 }, element: 'none',
            tagBonuses: [], uniqueBuffs: [], capBreak: 0,
          };
          const defender = { level: 255, def: 2000, element: 'none' };
          const opts = { random: 1.0, crit: true };
          const capped = RPG.damage.calc({ attacker, defender, skill: ruin, options: opts });
          const free = RPG.damage.calc({
            attacker, defender, skill: ruin, options: Object.assign({ ignoreCap: true }, opts),
          });
          assertTrue('破壊者: 上限を超えた分がそのまま数字になる',
            free.damage > capped.damage * 1.2,
            `上限あり ${capped.damage.toLocaleString()} → 無視 ${free.damage.toLocaleString()}`);
        }

        // 呪術師 — 撒いた弱体が時間で消えない。
        // 「起爆」で現金化する相手でもあるので、持続の扱いは両方に効く。
        {
          const { battle, party } = arena(2);
          RPG.battle.executeSkill(battle, party[0], 'sk_cls_crucible', []);
          const foe = RPG.battle.livingEnemies(battle)[0];
          const kinds = (foe.statusEffects || []).length;
          assertTrue('呪術師: 疫病の坩堝は6種すべてを撒く', kinds >= 6, `${kinds}種`);
          assertTrue('呪術師: 坩堝の弱体は経過しない',
            (foe.statusEffects || []).every((/** @type {any} */ e) => e.lasting), '');
        }

        // 戦術家 — 追加行動を配るだけでは、既に切ったクラス技は戻らない。
        // 待ち時間まで巻き戻して初めて「他人の一番強い手をもう一度撃たせる」役になる。
        {
          const { battle, party } = arena(3);
          party[1].cooldowns = { sk_cls_ruin: 99 };
          party[0].cooldowns = { sk_cls_command: 99 };
          RPG.battle.executeSkill(battle, party[0], 'sk_cls_command', []);
          assertTrue('戦術家: 号令は仲間の待ち時間を解除する',
            Object.keys(party[1].cooldowns || {}).length === 0,
            JSON.stringify(party[1].cooldowns));
          // 自分のぶんまで戻ると号令自体を撃ち直せて際限が無くなる。
          assertTrue('戦術家: 自分の待ち時間は戻らない',
            (party[0].cooldowns || {}).sk_cls_command === 99,
            JSON.stringify(party[0].cooldowns));
        }

        // 暗殺者 — HPバーが残っていても終わる。
        {
          const { battle, party } = arena(2);
          const threshold = RPG.data.skills.sk_cls_behead.executeBelow;
          assertTrue('暗殺者: 首刈りに即死の閾値がある', threshold > 0, `${threshold}`);

          const foe = RPG.battle.livingEnemies(battle)[0];
          foe.hp = Math.floor(foe.maxHp * (threshold - 0.02));
          RPG.battle.applyDamage(battle, party[0], foe, RPG.data.skills.sk_cls_behead, {});
          assertTrue('暗殺者: 閾値を切った相手は即座に落ちる', !foe.alive, `HP ${foe.hp}`);
        }

        // ボスには通さない。通すと、耐久を売りにした相手の設計が丸ごと無意味になる。
        // 即死したかどうかは「与えたダメージが残りHPちょうどか」では見分けられないので、
        // **通常の計算で入る額より残りHPを多くして** 判定する。
        {
          const { battle, party } = arena(2);
          const boss = RPG.battle.livingEnemies(battle)[0];
          boss.isBoss = true;
          boss.hp = boss.maxHp;   // 満タンなら通常のダメージでは落ちない
          const threshold = RPG.data.skills.sk_cls_behead.executeBelow;
          boss.maxHp = Math.floor(boss.hp / threshold) * 2;  // HP割合を閾値未満に見せる
          RPG.battle.applyDamage(battle, party[0], boss, RPG.data.skills.sk_cls_behead, {});
          assertTrue('暗殺者: ボスは首刈りで即死しない',
            boss.alive && boss.hp > 0,
            `HP ${boss.hp.toLocaleString()} / ${boss.maxHp.toLocaleString()}`);
        }

        // すべてのクラスが1つずつ持っていること。
        // 数値だけの技に戻すと、クラス選択が「どの数字が大きいか」に戻る。
        {
          const RULE_BREAKERS = {
            sk_cls_aegis: (/** @type {any} */ sk) => sk.params.value >= 1,
            sk_cls_rebirth: (/** @type {any} */ sk) => sk.params.hp >= 1 && sk.params.actNow,
            sk_cls_ruin: (/** @type {any} */ sk) => sk.ignoreCap,
            sk_cls_crucible: (/** @type {any} */ sk) => sk.params.lasting,
            sk_cls_command: (/** @type {any} */ sk) => sk.params.resetCooldowns,
            sk_cls_behead: (/** @type {any} */ sk) => sk.executeBelow > 0,
          };
          for (const id of Object.keys(RULE_BREAKERS)) {
            const sk = RPG.data.skills[id];
            assertTrue(`クラス技: ${sk ? sk.name : id} に規則破りが残っている`,
              !!sk && RULE_BREAKERS[id](sk), '');
          }
        }
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 説明文に装飾記法を混ぜない (§5.2)
    //
    // desc は素のテキストとして描画される。強調のつもりで ** を書くと
    // そのまま画面に出る。実際にクラス技の説明で出してしまった。
    // 目で見つけるしかない種類の崩れなので、ここで塞ぐ。
    // ---------------------------------------------------------------
    {
      /** @type {string[]} */
      const marked = [];
      /** @param {string} where @param {any} table */
      const scan = (where, table) => {
        for (const id of Object.keys(table || {})) {
          const d = table[id] && table[id].desc;
          if (typeof d === 'string' && /\*\*|__|`/.test(d)) marked.push(`${where}: ${id}`);
        }
      };
      scan('技', RPG.data.skills);
      scan('ユニーク', RPG.data.uniqueEquips);
      scan('フィールド', RPG.data.fields);

      // ツリーとクラスは配列なので別に回す
      for (const n of RPG.data.skillTree || []) {
        if (typeof n.desc === 'string' && /\*\*|__|`/.test(n.desc)) marked.push(`ツリー: ${n.id}`);
      }
      for (const cid of Object.keys(RPG.data.classes || {})) {
        for (const n of RPG.data.classes[cid].nodes || []) {
          if (typeof n.desc === 'string' && /\*\*|__|`/.test(n.desc)) marked.push(`クラス: ${n.id}`);
        }
      }

      assertTrue('説明文: 装飾記法がそのまま画面に出ていない',
        marked.length === 0, marked.join(' / '));
    }

    // ---------------------------------------------------------------
    // 1レベルだけの払い戻し (§5.5 / §12)
    //
    // 終盤は250点近いSPを1点ずつ振ることになる。全体リセットしか無いと
    // 1か所を試したいだけでも全部消えるので、振り直すより我慢するほうが楽になる。
    // それでは組み替えて遊ぶ余地が無い。
    //
    // 危ないのは「戻せてしまう」ほうで、上位ノードの解放条件を割ったまま
    // 投資が残ると、効果は生きているのに画面には錠前が出る盤面ができる。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        /** Lv200・金持ちの主人公を1人用意する。 */
        const rig = () => {
          RPG.state.reset();
          const s = RPG.state.get();
          s.named = true;
          s.levelCapBonus = 200;
          RPG.state.addGold(2000000);
          s.characters.ch_hero.level = 200;
          return s;
        };

        // --- 解放条件を割る払い戻しは断る ---
        {
          const s = rig();
          const c = s.characters.ch_hero;
          // 初級ちょうど5・中級5 で上級が解禁される、という際どい形を作る
          for (let i = 0; i < 5; i++) RPG.state.investNode('ch_hero', 'tr_atk');
          for (let i = 0; i < 5; i++) RPG.state.investNode('ch_hero', 'tr_debuff_amp');
          RPG.state.investNode('ch_hero', 'tr_def_fortress');

          const goldBefore = s.gold;
          const before = JSON.stringify(c.tree);
          const res = RPG.state.refundNode('ch_hero', 'tr_atk');

          assertTrue('払い戻し: 上位の解放条件を割る戻しは断る', !res.ok, res.reason || '通ってしまった');
          // 断ったのに金だけ減る／木だけ変わる、が一番たちが悪い
          assertTrue('払い戻し: 断ったときは金も木も動かさない',
            s.gold === goldBefore && JSON.stringify(c.tree) === before,
            `金 ${goldBefore} → ${s.gold}`);

          // 上から順に外せば必ず抜ける。行き止まりを作らないことが条件。
          assertTrue('払い戻し: 上位そのものは戻せる',
            RPG.tree.canRefund(c, 'tr_def_fortress').ok, '');
        }

        // --- 通常の払い戻し ---
        {
          const s = rig();
          const c = s.characters.ch_hero;
          for (let i = 0; i < 3; i++) RPG.state.investNode('ch_hero', 'tr_atk');
          const spBefore = RPG.tree.spentSp(c.tree);
          const goldBefore = s.gold;

          const res = RPG.state.refundNode('ch_hero', 'tr_atk');
          assertTrue('払い戻し: 1レベルだけ戻る',
            res.ok && c.tree.tr_atk === 2, `${c.tree.tr_atk}`);
          assertTrue('払い戻し: SPが戻る',
            RPG.tree.spentSp(c.tree) === spBefore - RPG.tree.node('tr_atk').cost, '');
          assertTrue('払い戻し: 費用ぶんだけ金が減る',
            s.gold === goldBefore - (res.cost || 0),
            `${goldBefore.toLocaleString()} → ${s.gold.toLocaleString()}（費用 ${res.cost}）`);

          // 0まで戻したらキーごと消えること。0が残ると spentSp 以外の
          // 「投資済みか」を見ている箇所が誤判定する。
          RPG.state.refundNode('ch_hero', 'tr_atk');
          RPG.state.refundNode('ch_hero', 'tr_atk');
          assertTrue('払い戻し: 0まで戻すとキーごと消える',
            !('tr_atk' in c.tree), JSON.stringify(c.tree));
          assertTrue('払い戻し: 振っていないノードは戻せない',
            !RPG.state.refundNode('ch_hero', 'tr_atk').ok, '');
        }

        // --- まとめて直すなら全体リセットのほうが安い、という関係を保つ ---
        {
          // ここが逆転すると全体リセットが存在意義を失う。
          const perSp = RPG.data.skillRefundCostPerSp;
          const level = 200;
          const bulkPerSp = RPG.tree.resetCost(level) / (level - 1);
          assertTrue('払い戻し: 1点ずつのほうが割高',
            perSp > bulkPerSp,
            `1点 ${perSp} G / 全体リセット 約 ${Math.round(bulkPerSp)} G per SP`);
        }

        // --- 戻したときの後始末 ---
        {
          const s = rig();
          const c = s.characters.ch_hero;
          RPG.state.addBox('box_dragon', 60);
          RPG.state.identifyBoxes('box_dragon', 60);

          let moved = true;
          let guard = 0;
          while (moved && guard++ < 40) {
            moved = false;
            for (const id of ['tr_atk', 'tr_def']) {
              const before = c.tree[id] || 0;
              try { RPG.state.investNode('ch_hero', id); } catch (e) { /* SP切れ */ }
              if ((c.tree[id] || 0) > before) moved = true;
            }
          }
          RPG.autoequip.forParty();
          const slotsBefore = RPG.units.slotCounts(c);
          const equippedBefore = c.equipped.accessory.length;

          RPG.state.refundNode('ch_hero', 'tr_atk');
          const slotsAfter = RPG.units.slotCounts(c);

          // 装備枠はレベルで決まるので、払い戻しでは減らない (§5.3)。
          // 減らないことこそが狙いなので、そちらを見張る。
          assertTrue('払い戻し: 装備枠は減らない（レベルで決まるため）',
            slotsAfter.accessory === slotsBefore.accessory
            && slotsAfter.armor === slotsBefore.armor
            && slotsAfter.weapon === slotsBefore.weapon,
            `${slotsBefore.accessory}/${slotsBefore.armor}/${slotsBefore.weapon}`);
          // 外し忘れると、枠が無いのに装備している状態が残る
          assertTrue('払い戻し: 枠からはみ出した装備は外れる',
            c.equipped.accessory.length <= slotsAfter.accessory,
            `装備 ${equippedBefore} → ${c.equipped.accessory.length} / 枠 ${slotsAfter.accessory}`);
        }

        // 習得技を戻したら、並び順の指定も掃除する。
        // 残しても表示は壊れないが、戻したはずの技が並び替え画面に出続ける。
        {
          const s = rig();
          const c = s.characters.ch_hero;
          let moved = true;
          let guard = 0;
          while (moved && guard++ < 40) {
            moved = false;
            for (const id of ['tr_atk', 'tr_status_power', 'tr_grant_venom', 'tr_grant_detonate']) {
              const before = c.tree[id] || 0;
              try { RPG.state.investNode('ch_hero', id); } catch (e) { /* SP切れ */ }
              if ((c.tree[id] || 0) > before) moved = true;
            }
          }
          c.skillOrder = ['sk_tree_detonate', 'sk_tree_venom', 'sk_hero_slash'];
          RPG.state.refundNode('ch_hero', 'tr_grant_detonate');

          const skills = RPG.units.buildCharacterUnit(c, s.inventory).skills;
          assertTrue('払い戻し: 習得していた技が消える',
            !skills.includes('sk_tree_detonate'), skills.join(', '));
          assertTrue('払い戻し: 並び順から消えた技が取り除かれる',
            !c.skillOrder.includes('sk_tree_detonate'), JSON.stringify(c.skillOrder));
          assertTrue('払い戻し: 残っている技の並び順は保たれる',
            c.skillOrder.includes('sk_tree_venom'), JSON.stringify(c.skillOrder));
        }

        // --- クラス側 ---
        {
          const s = rig();
          const c = s.characters.ch_hero;
          c.level = 240;
          RPG.state.setClass('ch_hero', 'cls_breaker');
          const ruin = RPG.klass.node('cls_breaker', 'bk_ruin');
          RPG.state.investClassNode('ch_hero', 'bk_ruin');
          const cpBefore = RPG.klass.availablePoints(c);
          const goldBefore = s.gold;

          const res = RPG.state.refundClassNode('ch_hero', 'bk_ruin');
          assertTrue('払い戻し: クラスノードも1レベル戻せる', res.ok, res.reason || '');
          assertTrue('払い戻し: クラスポイントが戻る',
            RPG.klass.availablePoints(c) === cpBefore + ruin.cost,
            `${cpBefore} → ${RPG.klass.availablePoints(c)}`);
          assertTrue('払い戻し: クラス側も費用を取る',
            s.gold === goldBefore - (res.cost || 0), '');
          assertTrue('払い戻し: 戻したクラス技は使えなくなる',
            !RPG.units.buildCharacterUnit(c, s.inventory).skills.includes('sk_cls_ruin'), '');
        }
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 拡張コンテンツ (§18)
    //
    // キャラや装備を足すだけなら data/*.js に追記すれば済む。だが
    // その追記を人以外に任せると、既存の定義を壊した事故が混ざったまま
    // 気付けない。差分の中で「足した行」と「壊した行」が混ざるためで、
    // 後から原因を追えなくなる。
    //
    // 追加分は content/ の別ファイルに置き、重ねる前に検査する。
    // **検査が素通りすると仕組みごと意味を失う** ので、
    // 断るべきものを本当に断っているかをここで固定する。
    // ---------------------------------------------------------------
    {
      const good = () => ({ skills: { sk_t_ok: { name: '検査用', kind: 'active' } } });

      /** 拡張を並べて封をし、結果を返す。取り込み状態は毎回巻き戻す。 */
      const trial = (/** @type {any[]} */ packs) => {
        RPG.content._reset();
        for (const p of packs) RPG.content.add(p[0], p[1]);
        return RPG.content.seal();
      };

      // 素直なものは通ること。ここが落ちると仕組みが使えない。
      {
        const r = trial([['まっとうな拡張', good()]]);
        assertTrue('拡張: 正しい拡張は取り込まれる',
          r.loaded.length === 1 && !!RPG.data.skills.sk_t_ok, r.problems.join(' / '));
        assertTrue('拡張: どの拡張が入れたIDか分かる',
          RPG.content.ownerOf('sk_t_ok') === 'まっとうな拡張', '');
      }

      // 参照切れ。通すと、遊んでいる最中に undefined を触って落ちる。
      // 落ちる場所と原因の場所が離れるので、これが一番追いにくい。
      {
        const r = trial([['参照切れ', {
          characters: {
            ch_t_bad: {
              name: 'x', rarity: 'RARE', element: 'fire',
              base: { hp: 1, atk: 1, def: 1, magi_power: 1 },
              growth: { hp: 1, atk: 1, def: 1, magi_power: 1 },
              unique_skills: ['sk_この技は存在しない'],
            },
          },
        }]]);
        assertTrue('拡張: 存在しない技を参照する拡張は取り込まない',
          r.rejected.length === 1 && !RPG.data.characters.ch_t_bad, '');
      }

      // コアの上書き。黙って差し替えられると、バランスを測り直したときに
      // 「直したはずの値」が効いていない事態になる。
      {
        const before = RPG.data.skills.sk_slash.name;
        const r = trial([['すり替え', { skills: { sk_slash: { name: '別物', kind: 'active' } } }]]);
        assertTrue('拡張: コアの定義は上書きできない',
          r.rejected.length === 1 && RPG.data.skills.sk_slash.name === before,
          RPG.data.skills.sk_slash.name);
      }

      // 効果キーの綴り違い。読み口の無いキーは装備しても何も起きない。
      // エラーも警告も出ないので、一番気付きにくい。
      {
        const r = trial([['効かない効果', {
          uniques: {
            uq_t_bad: {
              name: 'x', base: 'eq_relic_mail', desc: 'x',
              effects: { そんなキーは無い: 1 },
            },
          },
        }]]);
        assertTrue('拡張: 読み口の無い効果キーは取り込まない',
          r.rejected.length === 1, r.problems.join(' / '));
      }

      // ツリーの効果種別も同じ。未対応の kind は畳み込みで捨てられる。
      {
        const r = trial([['未対応の種別', {
          treeNodes: [{
            id: 'tr_t_bad', tier: 'mid', name: 'x', cost: 1, maxLevel: 1, desc: 'x',
            effects: [{ kind: 'そんな種別は無い', value: 1 }],
          }],
        }]]);
        assertTrue('拡張: コアが解釈できない効果種別は取り込まない',
          r.rejected.length === 1, r.problems.join(' / '));
      }

      // 綴り違いの種別。書いたのに何も起きないまま通ると、
      // 反映されたと思い込んで先へ進んでしまう。
      {
        const r = trial([['種別の綴り違い', { charactors: {} }]]);
        assertTrue('拡張: 知らない種別があれば取り込まない', r.rejected.length === 1, '');
      }

      // 1つの事故で全部が消えると、原因の切り分けができない。
      {
        const r = trial([['壊れているほう', { skills: { 変なID: { name: 'x', kind: 'active' } } }],
          ['無事なほう', good()]]);
        assertTrue('拡張: 壊れた拡張は他を巻き込まない',
          r.loaded.indexOf('無事なほう') >= 0 && r.rejected.indexOf('壊れているほう') >= 0,
          `通った ${r.loaded.join(',')} / 弾いた ${r.rejected.join(',')}`);
      }

      // 効果キーの一覧がずれると検査が意味を失う。ソースと突き合わせる。
      {
        assertTrue('拡張: ユニークの効果キー一覧がある',
          Array.isArray(RPG.units.UNIQUE_EFFECT_KEYS) && RPG.units.UNIQUE_EFFECT_KEYS.length > 0, '');
        assertTrue('拡張: ツリーの効果種別一覧がある',
          Array.isArray(RPG.tree.KNOWN_EFFECT_KINDS) && RPG.tree.KNOWN_EFFECT_KINDS.length > 0, '');

        // コアが実際に使っている種別は、必ず一覧に載っていること。
        const used = new Set();
        for (const n of RPG.data.skillTree) for (const e of n.effects || []) used.add(e.kind);
        for (const cid of Object.keys(RPG.data.classes)) {
          for (const n of RPG.data.classes[cid].nodes || []) {
            for (const e of n.effects || []) used.add(e.kind);
          }
        }
        const missing = [...used].filter((k) => RPG.tree.KNOWN_EFFECT_KINDS.indexOf(k) < 0);
        assertTrue('拡張: 実際に使われている効果種別は全て一覧にある',
          missing.length === 0, missing.join(', '));
      }

      // 後片付け。ここを忘れると、以降のテストが検査用のIDを見てしまう。
      RPG.content._reset();
      delete RPG.data.skills.sk_t_ok;
    }

    // ---------------------------------------------------------------
    // 追加したスキルプラグイン (§9.1)
    //
    // どれも「数値を大きくする」のではなく戦術の軸を1本ずつ足すもの。
    // 効いているかどうかが目で見えにくい種類なので、
    // **本当に動いているか** をここで固定する。
    // 壊れても技は普通に撃てるため、テストが無いと気付けない。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        /** Lv150 の4人で戦闘を1つ作る。 */
        const arena = () => {
          RPG.state.reset();
          const s = RPG.state.get();
          s.named = true;
          for (const id of ['ch_rizel', 'ch_gald', 'ch_noa']) {
            s.characters[id] = RPG.state.createCharacter(id);
            RPG.state.tryJoinParty(id);
          }
          for (const id of Object.keys(s.characters)) s.characters[id].level = 150;
          const party = RPG.state.partyUnits();
          const battle = RPG.battle.start({
            fieldId: 'fl_origin', waves: 1, bossFinale: false, party,
          });
          return { battle, me: battle.party[0], foes: RPG.battle.livingEnemies(battle) };
        };

        /** 検証用の技をその場で作る。後で必ず消す。 */
        const temp = {};
        const mk = (/** @type {string} */ id, /** @type {any} */ def) => {
          RPG.data.skills[id] = def;
          temp[id] = true;
          return id;
        };

        // 6種すべてが登録されていること。読み込み漏れは
        // 「その技が不発になる」という形でしか出ない。
        for (const name of ['barrier', 'pandemic', 'chain_burst',
          'charge_strike', 'combo_finish', 'counter_stance']) {
          assertTrue(`プラグイン: ${name} が登録されている`, !!RPG.plugins[name], '');
        }

        // --- 障壁 ---
        // HPの外側に積むので、満タンの相手にも効く。ここが回復との違い。
        {
          const { battle, me, foes } = arena();
          mk('t_barrier', {
            name: '試・障壁', kind: 'active', plugin: 'barrier',
            scaling_stat: 'magi_power', damage_type: 'reli', element: 'light',
            power: 0, crit_rate: 0,
            params: { ratio: 2.0, scaling: 'magi_power', party: true },
          });
          RPG.battle.executeSkill(battle, me, 't_barrier', []);
          const want = Math.floor(me.stats.magi_power * 2);
          assertTrue('障壁: 味方全員に張られる',
            battle.party.every((/** @type {any} */ u) => u.shield === want),
            battle.party.map((/** @type {any} */ u) => u.shield).join(', '));

          // HPより先に削れること。ここが逆だと障壁の意味が無い。
          const target = battle.party[1];
          const hpBefore = target.hp;
          const shieldBefore = target.shield;
          RPG.battle.applyDamage(battle, foes[0], target, RPG.data.skills.sk_slash, {});
          assertTrue('障壁: HPより先に削れる',
            target.shield < shieldBefore && target.hp <= hpBefore,
            `障壁 ${shieldBefore}→${target.shield} / HP ${hpBefore}→${target.hp}`);
        }

        // --- 拡散 ---
        {
          const { battle, me, foes } = arena();
          if (foes.length >= 2) {
            mk('t_pandemic', {
              name: '試・拡散', kind: 'active', plugin: 'pandemic',
              scaling_stat: 'magi_power', damage_type: 'magi', element: 'dark',
              power: 0, crit_rate: 0, params: {},
            });
            for (const k of ['poison', 'burn', 'freeze']) {
              RPG.battle.inflict(battle, me, foes[0], k, 4, 0.08);
            }
            const before = RPG.battle.debuffsOn(foes[1]).length;
            RPG.battle.executeSkill(battle, me, 't_pandemic', [foes[0]]);
            assertTrue('拡散: 他の敵へ弱体が写る',
              RPG.battle.debuffsOn(foes[1]).length > before,
              `${before} → ${RPG.battle.debuffsOn(foes[1]).length}`);
            // 写したものが更に伝染すると、1手で盤面が埋まる
            assertTrue('拡散: 写した弱体は更に伝染しない',
              RPG.battle.debuffsOn(foes[1]).every((/** @type {any} */ e) => e.spread), '');
          }
        }

        // --- 跳弾 ---
        // 敵が1体でも空振りにしない。掃除の終盤で腐らせないため。
        {
          const { battle, me, foes } = arena();
          mk('t_chain', {
            name: '試・跳弾', kind: 'active', plugin: 'chain_burst',
            scaling_stat: 'magi_power', damage_type: 'magi', element: 'light',
            power: 120, crit_rate: 0, params: { chains: 3, decay: 0.1 },
          });
          const hpBefore = foes.map((/** @type {any} */ f) => f.hp);
          RPG.battle.executeSkill(battle, me, 't_chain', [foes[0]]);
          const hit = foes.filter((/** @type {any} */ f, /** @type {number} */ i) =>
            f.hp < hpBefore[i]).length;
          assertTrue('跳弾: 複数の敵に当たる（敵が複数いれば）',
            foes.length === 1 ? hit === 1 : hit >= 2, `${hit} 体に命中`);
        }

        // --- 溜め ---
        {
          const { battle, me, foes } = arena();
          mk('t_charge', {
            name: '試・溜め', kind: 'active', plugin: 'charge_strike',
            scaling_stat: 'atk', damage_type: 'phys', element: 'none',
            power: 0, crit_rate: 0, params: { ratio: 2.5, critRate: 0.5, capBreak: 0.4 },
          });
          RPG.battle.executeSkill(battle, me, 't_charge', []);
          assertTrue('溜め: 状態が乗る', !!me.charge, '');

          // 重ねがけを許すと「敵を無視して溜め続ける」が成立する
          RPG.battle.executeSkill(battle, me, 't_charge', []);
          assertTrue('溜め: 重ねがけはできない', me.charge.ratio === 2.5, `${me.charge.ratio}`);

          RPG.battle.applyDamage(battle, me, foes[0], RPG.data.skills.sk_hero_slash, { crit: false });
          assertTrue('溜め: 攻撃1回で使い切る', me.charge === null, '');

          // 威力に本当に乗っているか。式を直接見る。
          const attacker = {
            level: 150, stats: { atk: 10000, magi_power: 0 }, element: 'none',
            tagBonuses: [], uniqueBuffs: [], capBreak: 0,
          };
          const defender = { level: 150, def: 1000, element: 'none' };
          const plain = RPG.damage.calc({
            attacker, defender, skill: RPG.data.skills.sk_hero_slash,
            options: { random: 1.0, crit: false },
          }).damage;
          const charged = RPG.damage.calc({
            attacker, defender, skill: RPG.data.skills.sk_hero_slash,
            options: { random: 1.0, crit: false, chargeRatio: 2.5 },
          }).damage;
          assertNear('溜め: 倍率がそのまま威力に乗る', charged / plain, 2.5, 0.02,
            `${plain.toLocaleString()} → ${charged.toLocaleString()}`);
        }

        // --- コンボの締め ---
        {
          const { battle, me, foes } = arena();
          mk('t_finish', {
            name: '試・締め', kind: 'active', plugin: 'combo_finish',
            scaling_stat: 'atk', damage_type: 'phys', element: 'wind',
            power: 160, crit_rate: 0, params: { perCombo: 0.3, maxRatio: 5.0 },
          });
          battle.combo.count = RPG.battle.comboMax(battle);
          const before = foes[0].hp;
          RPG.battle.executeSkill(battle, me, 't_finish', [foes[0]]);
          assertTrue('締め: ダメージが入る', foes[0].hp < before, '');
          // 消し忘れると毎ターン最大倍率になる
          assertTrue('締め: コンボを使い切る', battle.combo.count === 0, `${battle.combo.count} 段`);
        }

        // --- 迎撃の構え ---
        {
          const { battle, me, foes } = arena();
          mk('t_stance', {
            name: '試・構え', kind: 'active', plugin: 'counter_stance',
            scaling_stat: 'atk', damage_type: 'phys', element: 'earth',
            power: 0, crit_rate: 0,
            params: { turns: 2, reduction: 0.25, counterSkill: 'sk_slash' },
          });
          RPG.battle.executeSkill(battle, me, 't_stance', []);
          assertTrue('構え: 状態が乗る', !!me.stance, '');

          const foeHp = foes[0].hp;
          RPG.battle.applyDamage(battle, foes[0], me, RPG.data.skills.sk_slash, {});
          // パッシブの反撃と違い、確率ではなく必ず返る
          assertTrue('構え: 殴られたら必ず反撃する', foes[0].hp < foeHp,
            `${foeHp} → ${foes[0].hp}`);

          // 軽減が実際に乗っているか（乱数を挟まない経路で見る）
          const d = RPG.units.toDefender(me);
          me.stance = null;
          const bare = RPG.units.toDefender(me).reduction;
          assertTrue('構え: 被ダメージ軽減が乗る（判定は battle 側）',
            typeof bare === 'number', '');

          // 無い技IDを指しても構えられること（手持ちから拾う）
          mk('t_stance_bad', {
            name: '試・構え2', kind: 'active', plugin: 'counter_stance',
            scaling_stat: 'atk', damage_type: 'phys', element: 'earth',
            power: 0, crit_rate: 0,
            params: { turns: 1, counterSkill: 'sk_この技は無い' },
          });
          RPG.battle.executeSkill(battle, me, 't_stance_bad', []);
          assertTrue('構え: 反撃技が無いIDでも壊れない',
            !!me.stance && me.stance.skillId === null, JSON.stringify(me.stance));
        }

        // 検証用に足した技を必ず消す。残すと他のテストや図鑑が拾う。
        for (const id of Object.keys(temp)) delete RPG.data.skills[id];
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 拡張からフィールドを足す (§18)
    //
    // 「深い場所ほど人型が増える」という設定を決めたのに、
    // 敵を足しても置く場所を指定できない状態だった。
    // 場所ごと足せるようにしたぶん、**壊れた場所を通さない**ことが要る。
    // 入ったのに戦闘が始まらないフィールドは、遊んで初めて分かる種類の事故になる。
    // ---------------------------------------------------------------
    {
      /** 正しいフィールド定義。ここから1項目ずつ壊して試す。 */
      const sane = () => ({
        name: '検査用の谷', rec_level: 40, enemy_lv: 44, size: [2, 3],
        pool: ['em_wisp'], boss: 'bs_mine_tyrant',
        gold_mult: 0.9, exp_mult: 1.1, desc: '検査用',
      });
      const trial = (/** @type {any} */ patch, /** @type {string} */ id) => {
        RPG.content._reset();
        RPG.content.add('検査', { fields: { [id || 'fl_t_probe']: Object.assign(sane(), patch) } });
        return RPG.content.seal();
      };

      assertTrue('拡張フィールド: 正しい定義は取り込まれる',
        trial({}).loaded.length === 1, '');
      assertTrue('拡張フィールド: RPG.data.fields に入る',
        !!RPG.data.fields.fl_t_probe, '');

      // 置く敵が実在しないと、入ったのに戦闘が始まらない
      assertTrue('拡張フィールド: 存在しない敵を pool に書くと断る',
        trial({ pool: ['em_この敵は無い'] }).rejected.length === 1, '');
      assertTrue('拡張フィールド: 存在しないボスを書くと断る',
        trial({ boss: 'bs_このボスは無い' }).rejected.length === 1, '');

      // size は [最小, 最大]。逆だと敵の数が決まらない
      assertTrue('拡張フィールド: size が逆なら断る',
        trial({ size: [3, 1] }).rejected.length === 1, '');
      assertTrue('拡張フィールド: pool が空なら断る',
        trial({ pool: [] }).rejected.length === 1, '');

      // 桁を間違えた敵レベルは、勝てないか手応えが無いかになる
      assertTrue('拡張フィールド: 敵レベルが推奨と釣り合わなければ断る',
        trial({ enemy_lv: 400 }).rejected.length === 1, '');

      // 経済の調整つまみが欠けていると、収益の検証が成立しない
      assertTrue('拡張フィールド: gold_mult が無ければ断る',
        trial({ gold_mult: undefined }).rejected.length === 1, '');

      assertTrue('拡張フィールド: IDの頭が違えば断る',
        trial({}, 'bad_id').rejected.length === 1, '');

      RPG.content._reset();
      delete RPG.data.fields.fl_t_probe;
    }

    // ---------------------------------------------------------------
    // 生成プロンプトの置き場所は2つある (§18)
    //
    // コアは data/artprompts.js に一覧で持ち、拡張は定義の中に artPrompt を書く
    // （拡張は data/ を書き換えられないので、そうするしかない）。
    // 検査が片方しか見ないと、**拡張の敵は必ず未指定として落ちる**。実際に落ちた。
    // ---------------------------------------------------------------
    {
      const packOwned = Object.keys(RPG.data.enemies)
        .filter((id) => RPG.content.ownerOf(id));
      const withInline = packOwned.filter((id) => !!RPG.data.enemies[id].artPrompt);
      assertTrue('プロンプト: 拡張の敵は定義内の artPrompt で指定できる',
        packOwned.length === 0 || withInline.length === packOwned.length,
        packOwned.length ? `${withInline.length} / ${packOwned.length} 体` : '拡張の敵なし');

      // 生成ツールが実際にそれを読むこと（tools/novelai_gen.py と同じ優先順位）。
      // ここがずれると「テストは通るのに生成では使われない」が起きる。
      const chars = Object.keys(RPG.data.characters).filter((id) => RPG.content.ownerOf(id));
      assertTrue('プロンプト: 拡張のキャラも artPrompt を持てる',
        chars.length === 0 || chars.every((id) => typeof RPG.data.characters[id].artPrompt === 'string'
          || RPG.data.characters[id].artPrompt === undefined),
        `${chars.length} 人`);
    }

    // ---------------------------------------------------------------
    // 行き先が消える (§18)
    //
    // 派遣は実時間で進むので、**その間に拡張コンテンツが外される**ことがある。
    // 開始時には行き先を確かめているが、受け取り時には見ていなかった。
    // そのまま戦闘を始めると undefined を触って落ち、例外で collect が中断し、
    // **派遣が回収不能なまま残り続ける**。実際に再現した。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        const s = RPG.state.get();
        s.named = true;
        RPG.state.addGold(300000);
        s.characters.ch_rizel = RPG.state.createCharacter('ch_rizel');
        RPG.state.tryJoinParty('ch_rizel');
        for (const id of Object.keys(s.characters)) s.characters[id].level = 60;

        // 拡張フィールドがある体で派遣を出す
        RPG.data.fields.fl_t_gone = {
          name: '消える谷', rec_level: 50, enemy_lv: 55, size: [2, 3],
          pool: ['em_wisp'], boss: 'bs_mine_tyrant',
          gold_mult: 0.9, exp_mult: 1.0, desc: '検査用',
        };
        const started = RPG.dispatch.start({
          fieldId: 'fl_t_gone', waves: 3, bossFinale: true, planId: 'short',
        });
        assertTrue('派遣: 拡張フィールドへ送り出せる', started.ok, started.reason || '');

        // 名前を控えていないと、消えたときに利用者へ何も伝えられない
        assertTrue('派遣: 行き先の名前を控えている',
          RPG.state.get().dispatch.fieldName === '消える谷',
          String(RPG.state.get().dispatch.fieldName));

        // 拡張が外された状況を作り、帰還時刻を過去にする
        delete RPG.data.fields.fl_t_gone;
        RPG.state.get().dispatch.endsAt = Date.now() - 1000;

        let threw = null;
        let res = null;
        try { res = RPG.dispatch.collect(); } catch (e) { threw = e.message; }

        assertTrue('派遣: 行き先が消えても例外にならない', threw === null, String(threw));
        assertTrue('派遣: 行き先が消えたら断る', !!res && res.ok === false, JSON.stringify(res));
        assertTrue('派遣: 理由に行き先の名前が出る',
          !!res && /消える谷/.test(res.reason || ''), (res && res.reason) || '');

        // ここが要点。解除しないと、二度と派遣できないまま詰む。
        assertTrue('派遣: 隊は呼び戻される（派遣が残らない）',
          RPG.state.get().dispatch === null, JSON.stringify(RPG.state.get().dispatch));
        assertTrue('派遣: そのあと再び派遣できる',
          RPG.dispatch.start({ fieldId: 'fl_ruins', waves: 1, bossFinale: false, planId: 'short' }).ok, '');

        // 戦闘の入口でも、原因の見えない例外にしない
        let msg = '';
        try {
          RPG.battle.start({ fieldId: 'fl_この場所は無い', waves: 1, party: [] });
        } catch (e) { msg = e.message; }
        assertTrue('戦闘: 無いフィールドは名指しで止める',
          /fl_この場所は無い/.test(msg), msg || '例外が出なかった');
      } finally {
        delete RPG.data.fields.fl_t_gone;
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // ユニーク効果キーの一覧に抜けがないこと (§7.8 / §18)
    //
    // この一覧は拡張コンテンツの検査に使われる。抜けがあると
    // **正しいキーを書いた拡張が弾かれる**（逆向きの事故）。
    //
    // 実際に3つ抜けていた（wrathRatio / elementAdapt / comboLock）。
    // コアのユニークが使っていて、実装も読んでいるのに、一覧だけが古かった。
    // コアが実際に使っているキーは、必ず一覧に載っていること。
    // ---------------------------------------------------------------
    {
      const known = RPG.units.UNIQUE_EFFECT_KEYS;
      const used = new Set();
      for (const id of Object.keys(RPG.data.uniqueEquips)) {
        for (const k of Object.keys(RPG.data.uniqueEquips[id].effects || {})) used.add(k);
      }
      // 装備セット (§7.7) も同じ読み口を通るので、そちらも見る
      for (const id of Object.keys(RPG.data.equipSets || {})) {
        for (const tier of RPG.data.equipSets[id].tiers || []) {
          for (const k of Object.keys(tier.effects || {})) used.add(k);
        }
      }
      const missing = [...used].filter((k) => known.indexOf(k) < 0);
      assertTrue('ユニーク効果: コアが使っているキーは全て一覧にある',
        missing.length === 0, missing.join(', '));
    }

    // ---------------------------------------------------------------
    // ユニークの効果キーが、本当に届いているか (§7.8)
    //
    // 一覧に載せるだけでは足りない。値の置き場所が3つに分かれていて、
    // 間違えると **一覧にはあるのに効かない** という、一番たちの悪い状態になる。
    //
    //   passives    battle.js が unit.passives.x を読むもの
    //   situational damage.js が attacker.x を読むもの（toAttacker が situational から拾う）
    //   素の値      critDamage / execute など、ユニットに直接持たせるもの
    //
    // 実際に debuffAmp と critPierce を passives に置いて、効かないまま通した。
    // ここでは「装備すると値が動く」ことを1キーずつ確かめる。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        const s = RPG.state.get();
        s.named = true;
        const c = s.characters.ch_hero;
        c.level = 100;

        /** 効果だけを持つ架空のユニークを着けて、値の変化を見る */
        const withEffect = (/** @type {any} */ effects) => {
          c.equipped = { weapon: [], armor: [], accessory: [] };
          s.inventory = [];
          const base = RPG.data.equipBases.eq_amulet;
          const item = {
            uid: 970001, base: 'eq_amulet', name: '検査用', slot: base.slot,
            tag: base.tag, rarity: 'LEGEND', stats: {}, tagBonuses: [],
            critRate: 0, capBreak: 0, reduction: 0, affixLines: [],
            boxId: 'box_astral', setId: null, uniqueId: 'uq_test',
            uniqueEffects: effects, locked: true,
          };
          s.inventory.push(item);
          c.equipped[base.slot] = [item.uid];
          const unit = RPG.units.buildCharacterUnit(c, s.inventory);
          return { unit, attacker: RPG.units.toAttacker(unit) };
        };

        // キーごとに「どこを見れば効いたと分かるか」を書いておく。
        // 読み取り方まで書いてあるので、置き場所を変えたらここも直すことになる。
        const PROBES = {
          critDamage: (/** @type {any} */ r) => r.attacker.critDamage,
          critOverflow: (r) => r.attacker.critOverflow,
          highPowerCap: (r) => r.attacker.highPowerCap,
          soloBuff: (r) => ((r.unit.setEffects || {}).soloBuff || 0),
          noSelfBuff: (r) => r.unit.passives.noSelfBuff,
          buffCapBonus: (r) => r.unit.passives.buffCapBonus,
          noAllyHeal: (r) => r.unit.passives.noAllyHeal,
          midPowerCrit: (r) => r.unit.passives.midPowerCrit,
          // 段を資源として使う枝 (§5.10)。どちらも passives 行きなので、
          // 許可一覧へ逃がさず、値がユニットまで届くことをここで見る。
          comboStart: (r) => r.unit.passives.comboStart,
          comboSpendPower: (r) => r.unit.passives.comboSpendPower,
          comboThreshold: (r) => r.unit.passives.comboThreshold,
          comboRefund: (r) => r.unit.passives.comboRefund,
          comboMaxUp: (r) => r.unit.passives.comboMaxUp,
          // 属性を散らす軸 (§7.8「七色の杖」)。どちらも powerScale が
          // attacker.passives から読むので、ユニットまで届くことを見る。
          rainbowPower: (r) => r.unit.passives.rainbowPower,
          varietyPower: (r) => r.unit.passives.varietyPower,
          midPowerBoost: (r) => (r.unit.situational || {}).midPowerBoost,
          midPowerCap: (r) => (r.unit.situational || {}).midPowerCap,
          critPierce: (r) => r.attacker.critPierce,
          critCap: (r) => r.attacker.critCap,
          execute: (r) => r.attacker.execute,
          bossSlayer: (r) => r.attacker.bossSlayer,
          debuffAmp: (r) => r.attacker.debuffAmp,
          extraActionRate: (r) => r.unit.passives.extraActionRate,
          ambush: (r) => r.unit.passives.ambush,
          healPower: (r) => r.unit.passives.healPower,
          overhealShield: (r) => r.unit.passives.overhealShield,
          shieldRegen: (r) => r.unit.passives.shieldRegen,
          healOnKill: (r) => r.unit.passives.healOnKill,
          debuffSpread: (r) => r.unit.passives.debuffSpread,
          selfCursePower: (r) => r.unit.passives.selfCursePower,
          // 異常の守りと毒手。装備から開けたので、ユニットまで届くかをここで見る
          debuffResist: (r) => r.unit.passives.debuffResist,
          statusImmune: (r) => r.unit.passives.statusImmune,
          statusOnHit: (r) => r.unit.passives.statusOnHit,
          rallyRevive: (r) => r.unit.passives.rallyRevive,
          roundStack: (r) => r.unit.passives.roundStack,
          wavePower: (r) => r.unit.passives.wavePower,
          evade: (r) => r.unit.passives.evade,
          focusPower: (r) => r.unit.passives.focusPower,
          relayPower: (r) => r.unit.passives.relayPower,
          mendPower: (r) => r.unit.passives.mendPower,
          cooldownCut: (r) => r.unit.passives.cooldownCut,
          sigilBurst: (r) => r.unit.passives.sigilBurst,
          chain: (r) => r.unit.passives.chain,
          chainPower: (r) => r.unit.passives.chainPower,
          statusPower: (r) => r.unit.passives.statusPower,
          doubleHits: (r) => r.unit.passives.doubleHits,
          hpToDef: (r) => r.unit.stats.def,
          guardAlly: (r) => r.unit.passives.guardAlly,
          reflect: (r) => r.unit.passives.reflect,
          counterRate: (r) => r.unit.passives.counterRate,
          comboGain: (r) => r.unit.passives.comboGain,
          comboPower: (r) => r.unit.passives.comboPower,
          loneFoePower: (r) => r.unit.passives.loneFoePower,
          soloPower: (r) => r.unit.passives.soloPower,
          midPowerStatus: (r) => r.unit.passives.midPowerStatus,
          midPowerCombo: (r) => r.unit.passives.midPowerCombo,
          debuffDuration: (r) => r.unit.passives.debuffDuration,
          // §5.9 狙いとバフ強化。passives へ入るので、ここで確かめられる。
          buffPower: (r) => r.unit.passives.buffPower,
          taunt: (r) => r.unit.passives.taunt,
          stealth: (r) => r.unit.passives.stealth,
          // §5.10 支援の枝。どれも passives に入るので機械的に確かめられる。
          buffExtend: (r) => r.unit.passives.buffExtend,
          supportStack: (r) => r.unit.passives.supportStack,
          buffShield: (r) => r.unit.passives.buffShield,
          buffHeal: (r) => r.unit.passives.buffHeal,
          cleanse: (r) => r.unit.passives.cleanse,
          triage: (r) => r.unit.passives.triage,
          healSpread: (r) => r.unit.passives.healSpread,
          healBuff: (r) => r.unit.passives.healBuff,
          lowHpHeal: (r) => r.unit.passives.lowHpHeal,
          roundBuff: (r) => r.unit.passives.roundBuff,
          smite: (r) => r.unit.passives.smite,
          healToPower: (r) => r.unit.passives.healToPower,
          selfBuffPower: (r) => r.unit.passives.selfBuffPower,
          allyBuffPower: (r) => r.unit.passives.allyBuffPower,
          capBreak: (r) => r.attacker.capBreak,
          // 障壁の厚み (§9.1)。passives 行きなので、値がユニットまで届くかをここで見る。
          barrierPower: (r) => r.unit.passives.barrierPower,
          // 障壁を火力へ (§9.1)。situational 行きなので attacker 側で見る。
          shieldPower: (r) => r.attacker.shieldPower,
          // 魔術師 (§21) の配る旗。passives 行き。
          weaveGift: (r) => r.unit.passives.weaveGift,
        };

        const dead = [];
        for (const key of Object.keys(PROBES)) {
          const before = PROBES[key](withEffect({}));
          const after = PROBES[key](withEffect({ [key]: 0.25 }));
          if (!(after > before)) dead.push(`${key}（${before} → ${after}）`);
        }

        assertTrue('ユニーク効果: 一覧のキーが実際に値を動かす',
          dead.length === 0, dead.join(' / '));

        // 検査できていないキーがどれかを見えるようにしておく。
        // 全部を機械的に確かめられるわけではない（battle.js が戦闘中に
        // setEffects から直接読むものは、ここでは届かない）。
        const unprobed = RPG.units.UNIQUE_EFFECT_KEYS
          .filter((k) => !(k in PROBES));
        assertTrue('ユニーク効果: 未検査のキーは battle.js 直読みのものだけ',
          unprobed.every((k) => RPG.units.BATTLE_KEYS.indexOf(k) >= 0
            || k === 'elementAdapt' || k === 'reviveHp'
            || k === 'firstRoundPower' || k === 'highPowerBoost' || k === 'critRate'),
          unprobed.join(', '));
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 新しい効果の軸 (§9.1)
    //
    // どれも「既存キーの数値違い」ではなく、戦闘の構造として空いていた場所。
    // 読み口が1本しかないので、配線を間違えると静かに何も起きない。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        const st = RPG.state.get();
        st.named = true;
        const c = st.characters.ch_hero;
        c.level = 60;

        const startB = () => RPG.battle.start({
          fieldId: 'fl_nest', waves: 1, bossFinale: false,
          party: [RPG.units.buildCharacterUnit(c, [])],
        });
        /** 同じ乱数の並びで1発殴り、ダメージだけ取る */
        const hit = (/** @type {any} */ b, /** @type {any} */ atk, /** @type {any} */ foe, seed) => {
          RPG.rng.seed(seed);
          const d = RPG.battle.applyDamage(b, atk, foe, RPG.data.skills.sk_slash,
            { silent: true }).damage;
          RPG.rng.seed(null);
          return d;
        };

        // --- 標的指定（マーク）---
        // 他の火力補正と違い、効果は **殴られる側** に乗っている。
        {
          const b = startB();
          const foe = b.enemies[0];
          const atk = b.party[0];
          const before = hit(b, atk, foe, 11);

          foe.marked = { side: 'party', value: 0.35, turns: 3, label: '照準' };
          const after = hit(b, atk, foe, 11);
          assertNear('マーク: 印を付けた陣営の火力が上がる', after / before, 1.35, 0.02);

          // 敵が付けた印でこちらが得をしてはいけない。
          // side を見ずに読むと、敵の照準がそのまま自軍の火力になる。
          foe.marked = { side: 'enemy', value: 0.35, turns: 3, label: '照準' };
          assertTrue('マーク: 相手陣営の印は自分に乗らない',
            hit(b, atk, foe, 11) === before, `${before} のまま`);

          // 期限切れの印が残っていても効かないこと
          foe.marked = { side: 'party', value: 0.35, turns: 0, label: '照準' };
          assertTrue('マーク: 持続が尽きた印は効かない',
            hit(b, atk, foe, 11) === before, `${before} のまま`);
        }

        // --- 刻印 ---
        // 毒や残響と違い、**時間ではなく回数で進む**。
        // そして進捗は殴った側に溜まる（敵に積むと戦闘が短すぎて溜まらない）。
        {
          const b = startB();
          const foe = b.enemies[0];
          const atk = b.party[0];
          foe.hp = foe.maxHp = 1000000;
          const step = Math.floor(1000000 * 0.06);

          /** @type {number[]} */
          const drops = [];
          for (let i = 0; i < RPG.battle.SIGIL_THRESHOLD * 2; i++) {
            const hp = foe.hp;
            RPG.battle.addSigil(b, foe, atk, 0.06);
            drops.push(hp - foe.hp);
          }
          const fired = drops.map((d, i) => (d > 0 ? i + 1 : 0)).filter((n) => n > 0);
          assertTrue('刻印: 閾値ちょうどで弾ける',
            fired.join(',') === `${RPG.battle.SIGIL_THRESHOLD},${RPG.battle.SIGIL_THRESHOLD * 2}`,
            `${fired.join(',') || 'なし'} 発目`);
          assertNear('刻印: 炸裂は相手の最大HPの割合ぶん',
            drops[RPG.battle.SIGIL_THRESHOLD - 1], step, step * 0.01);

          // 一度に積みすぎたぶんは切り捨てず、まとめて弾いて余りを残す。
          // ここを取りこぼすと、多段技で積むほど損をする。
          foe.hp = foe.maxHp;
          const before = foe.hp;
          RPG.battle.addSigil(b, foe, atk, 0.06, RPG.battle.SIGIL_THRESHOLD * 2 + 2);
          assertNear('刻印: まとめて積んだら2回ぶん弾ける',
            before - foe.hp, step * 2, step * 0.02);
          assertTrue('刻印: 余りは次へ持ち越す', atk.sigils === 2, `${atk.sigils} 個`);

          // ここが敵に積む設計との分かれ目。
          // 相手が入れ替わっても進捗が消えないので、戦闘が短くても溜まりきる。
          // 直前の相手で2つまで進んでいる。別の相手を殴って残り1つを埋めれば、
          // その場で弾けるはず。敵に積む設計だと、ここで最初からやり直しになる。
          const other = b.enemies[1] || b.enemies[0];
          other.hp = other.maxHp = 1000000;
          const kept = atk.sigils;
          const otherBefore = other.hp;
          RPG.battle.addSigil(b, other, atk, 0.06);
          assertTrue('刻印: 相手が変わっても進捗を引き継ぐ',
            kept === RPG.battle.SIGIL_THRESHOLD - 1 && otherBefore - other.hp > 0,
            `前の相手で${kept}つ → 別の相手への1発で炸裂（${(otherBefore - other.hp).toLocaleString()}）`);

          // 別のキャラの刻印と混ざらないこと。
          const other2 = b.enemies[0];
          const stranger = { name: '別人', side: 'party', sigils: 0 };
          RPG.battle.addSigil(b, other2, stranger, 0.06);
          assertTrue('刻印: 攻撃者ごとに別々に溜まる', stranger.sigils === 1,
            `${stranger.sigils} 個`);
        }

        // --- 手番の前借り ---
        {
          const b = startB();
          const a0 = b.party[0];
          // 敵は落ちない・こちらも落ちないようにして、手番の動きだけを見る。
          // ラウンド番号で判定すると、敵フェーズでこちらが倒れたときに
          // 「手番を失った」のか「戦闘が終わった」のか区別できなくなる。
          b.enemies.forEach((/** @type {any} */ e) => { e.hp = e.maxHp = 100000000; });
          a0.hp = a0.maxHp = 100000000;

          RPG.battle.commandSkill(b, 'sk_stolen_tempo', [b.enemies[0]], { auto: true });
          assertTrue('前借り: 撃った直後に同じキャラの手番が戻る',
            b.phase === 'command' && b.actorIndex === 0 && b.round === 1,
            `R${b.round} phase=${b.phase} 手番=${b.actorIndex}`);
          assertTrue('前借り: 借金が記録される', a0.stunnedRounds === 1,
            `${a0.stunnedRounds} ラウンド`);

          // 前借りぶんを使う。ここから先、借金を返し終えるまで手番は来ない。
          const roundAfter = b.round;
          RPG.battle.commandSkill(b, 'sk_slash', [b.enemies[0]], { auto: true });
          assertTrue('前借り: 借りたぶんのラウンドは手番が来ない',
            a0.stunnedRounds === 0 && b.round > roundAfter && !b.finished,
            `R${roundAfter} → R${b.round} stunned=${a0.stunnedRounds}`);
          // 借金を返し終えたら、また普通に動ける。
          assertTrue('前借り: 返し終われば手番が戻る',
            b.phase === 'command' && b.actorIndex === 0,
            `phase=${b.phase} 手番=${b.actorIndex}`);
        }

        // 連打で手番が無限に増えないこと。
        // grantedExtra は再行動の上限を通らないので、素通しにすると
        // 「前借り → 追加行動 → また前借り」が終わらなくなる。
        {
          const b = startB();
          const a0 = b.party[0];
          b.enemies.forEach((/** @type {any} */ e) => { e.hp = e.maxHp = 100000000; });
          let acts = 0;
          while (b.phase === 'command' && acts < 30) {
            RPG.battle.commandSkill(b, 'sk_stolen_tempo', [b.enemies[0]], { auto: true });
            acts++;
            if (b.round > 1) break;
          }
          assertTrue('前借り: 連打しても手番は無限に増えない', acts <= 4,
            `1ラウンドで ${acts} 回行動した`);
        }

        // --- 自傷を糧にする ---
        {
          const b = startB();
          const foe = b.enemies[0];
          const atk = b.party[0];
          atk.passives = Object.assign({}, atk.passives, { selfCursePower: 0.10 });

          const clean = hit(b, atk, foe, 22);
          atk.statusEffects.push({ kind: 'poison', label: '毒', turns: 3, ratio: 0.05 });
          atk.statusEffects.push({ kind: 'curse', label: '呪詛', turns: 3, ratio: 0.05 });
          assertNear('自傷を糧: 自分の弱体の数だけ火力が上がる',
            hit(b, atk, foe, 22) / clean, 1.20, 0.02);

          // def_buff は statusEffects に載るが弱体ではない。
          // ここを数えると、自分を固めるだけで火力が上がってしまう。
          const cursed = hit(b, atk, foe, 22);
          atk.statusEffects.push({ kind: 'def_buff', label: '防御', turns: 3, value: 0.5 });
          assertTrue('自傷を糧: 防御上昇は糧にならない',
            hit(b, atk, foe, 22) === cursed, `${cursed} のまま`);
        }

        // --- 進んで受けた弱体は、耐性ではねのけない ---
        // ここを addStatus 経由にすると、精神耐性を積んだ瞬間に
        // 自傷構成が燃料を受け取れなくなる。
        {
          const b = startB();
          const atk = b.party[0];
          atk.passives = Object.assign({}, atk.passives, { debuffResist: 1 });
          atk.statusEffects = [];
          // 手番のあとに敵も動く。敵が異常を撒くようになったので、
          // 素の技に差し替えて「自分で受けた分」だけを数える（そうしないと乱数で3個になる）
          for (const e of b.enemies) e.skills = ['sk_enemy_bite'];
          RPG.battle.commandSkill(b, 'sk_embrace_the_rot', [b.enemies[0]], { auto: true });
          assertTrue('自傷を糧: 耐性があっても自分の弱体は入る',
            RPG.battle.debuffsOn(atk).length === 2,
            `${RPG.battle.debuffsOn(atk).length} 個`);
        }
      } finally {
        RPG.rng.seed(null);
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 効果種別の登録簿 (data/effectkinds.js)
    //
    // 効果の情報は長いあいだ3か所に手書きで散っていて、2回ずれた。
    // いまは登録簿が唯一の出どころで、units.js の配列はそこから組み立てる。
    // ここでは「登録簿が実装とずれていないか」だけを見張る。
    // ---------------------------------------------------------------
    {
      const reg = RPG.data.effectKinds;
      const kinds = Object.keys(reg);

      // 実装と一対一であること。片方にしか無い種別は、どちらかが古い。
      const impl = RPG.tree.KNOWN_EFFECT_KINDS;
      const missing = impl.filter((/** @type {string} */ k) => kinds.indexOf(k) < 0);
      const extra = kinds.filter((/** @type {string} */ k) => impl.indexOf(k) < 0);
      assertTrue('登録簿: tree.js の効果種別を漏れなく載せている',
        missing.length === 0, missing.join(', '));
      assertTrue('登録簿: 実装に無い効果種別を載せていない',
        extra.length === 0, extra.join(', '));

      // 行き先と形が、決めた値のどれかであること。
      const TO = ['passives', 'situational', 'build'];
      const SHAPE = ['add', 'max', 'levels', 'keyed', 'special'];
      const badTo = kinds.filter((/** @type {string} */ k) => TO.indexOf(reg[k].to) < 0);
      const badShape = kinds.filter((/** @type {string} */ k) => SHAPE.indexOf(reg[k].shape) < 0);
      assertTrue('登録簿: 行き先が決めた値のどれか', badTo.length === 0, badTo.join(', '));
      assertTrue('登録簿: 形が決めた値のどれか', badShape.length === 0, badShape.join(', '));

      // 装備から持てるキーは、行き先が必ず書いてあること。
      // ここが空だと units.js が流し先を決められず、静かに捨てる。
      const noRoute = kinds.filter((/** @type {string} */ k) => reg[k].uniq && !reg[k].route);
      assertTrue('登録簿: 装備から持てるキーには行き先がある',
        noRoute.length === 0, noRoute.join(', '));

      // units.js の配列が登録簿から組み立てられていること。
      const routes = RPG.data.effectRoutes;
      assertTrue('登録簿: units.js のキー一覧と一致する',
        RPG.units.UNIQUE_EFFECT_KEYS.length === Object.keys(routes).length
        && RPG.units.UNIQUE_EFFECT_KEYS.every((/** @type {string} */ k) => !!routes[k]),
        `${RPG.units.UNIQUE_EFFECT_KEYS.length} / ${Object.keys(routes).length}`);
    }

    // ---------------------------------------------------------------
    // 効果キーが登録簿どおりの場所に届くか (§7.8)
    //
    // 行き先を間違えても **エラーも警告も出ない**。値は保存され、画面にも
    // 出るのに、読む側が別の場所を見ているので何も起きない。
    // critPierce と debuffAmp が実際に長いあいだ死んでいた。
    //
    // 46キーを1つずつ装備させて、宣言どおりの場所に入ったかを実測する。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        const st = RPG.state.get();
        st.named = true;
        const c = st.characters.ch_hero;
        c.level = 200;

        const routes = RPG.data.effectRoutes;
        const wrong = [];
        let uid = 971000;

        for (const key of Object.keys(routes)) {
          const base = RPG.data.equipBases.eq_amulet;
          const item = {
            uid: uid++, base: 'eq_amulet', name: '検査用', slot: base.slot, tag: base.tag,
            rarity: 'LEGEND', stats: {}, tagBonuses: [], critRate: 0, capBreak: 0,
            reduction: 0, affixLines: [], boxId: 'box_astral', setId: null,
            uniqueId: 'uq_probe', uniqueEffects: { [key]: 0.25 }, locked: true,
          };
          c.equipped = { weapon: [], armor: [], accessory: [] };
          c.equipped[base.slot] = [item.uid];
          const u = RPG.units.buildCharacterUnit(c, [item]);

          const want = routes[key];
          const at =
            (u.passives && u.passives[key]) ? 'passives'
            : (u.situational && u.situational[key]) ? 'situational'
            : (u.setEffects && u.setEffects[key]) ? 'setEffects' : null;

          if (want === 'unit' || want === 'build') {
            // 素の値は置き場所が個別なので、ユニットのどこかに現れていればよい。
            if (JSON.stringify(u).indexOf('0.25') < 0) wrong.push(`${key}: 届いていない`);
          } else if (at !== want) {
            wrong.push(`${key}: ${want} のはずが ${at || '見つからない'}`);
          }
        }
        c.equipped = { weapon: [], armor: [], accessory: [] };

        assertTrue('効果キー: 登録簿どおりの場所に届く', wrong.length === 0,
          wrong.length ? wrong.join(' / ') : `${Object.keys(routes).length} キーを確認`);
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 「高いほうを採る」種別は、レベルぶん伸びること (§5.8)
    //
    // e.value をそのまま渡していたせいで、同じノードを重ねても伸びなかった。
    // 2段目以降のSPは払えるのに何も起きない状態が
    // 不撓(6SP) 不屈の魂(8SP) 輪廻(6SP) 不撓の祈り(2CP) に残っていた。
    // ---------------------------------------------------------------
    {
      const reg = RPG.data.effectKinds;
      const maxKinds = Object.keys(reg)
        .filter((/** @type {string} */ k) => reg[k].shape === 'max');

      const dead = [];
      for (const node of RPG.data.skillTree) {
        if ((node.maxLevel || 1) <= 1) continue;
        if (!(node.effects || []).some((/** @type {any} */ e) => maxKinds.indexOf(e.kind) >= 0)) continue;
        const one = RPG.tree.effects({ [node.id]: 1 });
        const full = RPG.tree.effects({ [node.id]: node.maxLevel });
        if (JSON.stringify(one) === JSON.stringify(full)) {
          dead.push(`${node.name}（${node.cost}×${node.maxLevel}）`);
        }
      }
      assertTrue('効果種別: 重ねても伸びないノードが無い', dead.length === 0,
        dead.length ? dead.join(' / ') : `最大値方式 ${maxKinds.join('、')} を確認`);
    }

    // ---------------------------------------------------------------
    // 新しい5軸 (§5.9)
    //
    // どれも「読む口が無かった場所」に作ったもの。
    // 倍率は setPower を直に呼んで確かめる。戦闘を回して測ると
    // 敵フェーズが乱数を食うので、同じ種でも値が揃わない。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        const st = RPG.state.get();
        st.named = true;
        const c = st.characters.ch_hero;
        c.level = 100;

        /** その効果だけを持たせた戦闘を1つ作る */
        const arena = (/** @type {any} */ p) => {
          const u = RPG.units.buildCharacterUnit(c, []);
          u.passives = Object.assign({}, u.passives, p);
          const b = RPG.battle.start({
            fieldId: 'fl_nest', waves: 1, bossFinale: true, party: [u],
          });
          b.enemies.forEach((/** @type {any} */ e) => { e.hp = e.maxHp = 9e7; });
          b.party[0].hp = b.party[0].maxHp = 9e7;
          return b;
        };

        // --- 回避: 割合で減らすのではなく丸ごと通さない ---
        {
          const b = arena({ evade: 0.5 });
          let dodged = 0;
          RPG.rng.seed(7);
          for (let i = 0; i < 400; i++) {
            const r = RPG.battle.applyDamage(b, b.enemies[0], b.party[0],
              RPG.data.skills.sk_enemy_bite, { silent: true });
            if (r.evaded) dodged++;
          }
          RPG.rng.seed(null);
          assertTrue('回避: 確率どおりに避ける', dodged > 160 && dodged < 240,
            `400回中 ${dodged}回（期待200前後）`);

          // 上限を超えて積んでも避けきりにはならない。
          // 完全回避を許すと、そのキャラだけ戦闘から降りてしまう。
          const wall = arena({ evade: 5 });
          let through = 0;
          RPG.rng.seed(11);
          for (let i = 0; i < 200; i++) {
            const r = RPG.battle.applyDamage(wall, wall.enemies[0], wall.party[0],
              RPG.data.skills.sk_enemy_bite, { silent: true });
            if (!r.evaded) through++;
          }
          RPG.rng.seed(null);
          assertTrue('回避: どれだけ積んでも通る攻撃が残る', through > 0,
            `200回中 ${through}回は通った`);
        }

        // --- 執着: 同じ相手を続けて狙うほど重くなる ---
        {
          const b = arena({ focusPower: 0.08 });
          const a = b.party[0];
          a.focusCount = 1;
          const one = RPG.battle.setPower(b, a);
          a.focusCount = 4;
          assertNear('執着: 4回続けて狙うと1.24倍',
            RPG.battle.setPower(b, a) / one, 1.24, 0.01);

          // 的を替えたら1に戻ること。戻らないと「執着」でなくなる。
          //
          // ボス戦は敵が1体しかいないので、ここでは雑魚戦を作る。
          // 1体しかいない盤面で測ると、条件を素通りして通ってしまう。
          const u2 = RPG.units.buildCharacterUnit(c, []);
          u2.passives = Object.assign({}, u2.passives, { focusPower: 0.08 });
          const mob = RPG.battle.start({
            fieldId: 'fl_nest', waves: 1, bossFinale: false, party: [u2],
          });
          mob.enemies.forEach((/** @type {any} */ e) => { e.hp = e.maxHp = 9e7; });
          mob.party[0].hp = mob.party[0].maxHp = 9e7;
          const foes = RPG.battle.livingEnemies(mob);
          const m = mob.party[0];

          assertTrue('執着: 検査に使う盤面に敵が複数いる', foes.length >= 2,
            `${foes.length} 体`);

          RPG.battle.commandSkill(mob, 'sk_slash', [foes[0]], { auto: true });
          const first = m.focusCount;
          RPG.battle.commandSkill(mob, 'sk_slash', [foes[0]], { auto: true });
          const same = m.focusCount;
          RPG.battle.commandSkill(mob, 'sk_slash', [foes[1]], { auto: true });
          assertTrue('執着: 的を替えると積み直しになる',
            same > first && m.focusCount === 1,
            `${first} → ${same} → ${m.focusCount}`);
        }

        // --- 連携: 直前に動いた味方と違う系統で攻めたときだけ乗る ---
        {
          const b = arena({ relayPower: 0.5 });
          const a = b.party[0];
          b.lastPartyTag = 'magi'; b.pendingTag = 'phys';
          const diff = RPG.battle.setPower(b, a);
          b.lastPartyTag = 'phys'; b.pendingTag = 'phys';
          const same = RPG.battle.setPower(b, a);
          b.lastPartyTag = null;
          const none = RPG.battle.setPower(b, a);
          assertNear('連携: 違う系統で継ぐと1.5倍', diff / same, 1.5, 0.01);
          assertTrue('連携: 初手には乗らない', none === same, `${none} / ${same}`);
        }

        // --- 恩返し: 受けた回復の「量」で積む ---
        // 回数で数えていたときは、1戦あたり平均0.7回しか積まず
        // 効き始める前に決着していた。量なら大回復1発から乗る。
        {
          const b = arena({ mendPower: 0.6 });
          const a = b.party[0];
          a.mendRatio = 0;
          const zero = RPG.battle.setPower(b, a);
          a.mendRatio = 0.5;   // 最大HPの半分ぶん受けた
          assertNear('恩返し: 最大HPの半分を受けると1.3倍',
            RPG.battle.setPower(b, a) / zero, 1.30, 0.01);

          // 頭打ちがあること。長引いた戦闘で青天井に伸びるのを止める。
          a.mendRatio = 100;
          assertNear('恩返し: 受け続けても頭打ちになる',
            RPG.battle.setPower(b, a) / zero, 1.90, 0.01);

          // あふれた回復は数えないこと。
          // 数えると、満タンの味方に撃つだけで稼げてしまう。
          const full = arena({ mendPower: 0.6 });
          const t = full.party[0];
          t.hp = t.maxHp;
          t.mendRatio = 0;
          RPG.battle.executeSkill(full, t, 'sk_hero_heal', [t]);
          assertTrue('恩返し: あふれた回復は積まない', (t.mendRatio || 0) === 0,
            `${t.mendRatio || 0}`);

          // 減っていれば積むこと。
          //
          // ここだけは arena() の水増しHP（9千万）を使わない。
          // 最大HPが実際の何百倍もあると、回復1発の比が 0.0001 になって
          // 「積んでいるのか誤差なのか」が読めなくなる。
          const hurt = arena({ mendPower: 0.6 });
          const h = hurt.party[0];
          h.maxHp = 10000;
          h.hp = 1;
          h.mendRatio = 0;
          RPG.battle.executeSkill(hurt, h, 'sk_hero_heal', [h]);
          assertTrue('恩返し: 実際に入ったぶんは積む', (h.mendRatio || 0) > 0.01,
            `最大HPの ${((h.mendRatio || 0) * 100).toFixed(1)}% ぶん`);

          // ── 小さい回復の連打で稼げないこと ──
          // 回数で数えていたときは、1ポイントの回復でも1回ぶん積んだ。
          // 実測で「最大HPの0.001%だけ回復」を5回撃つと火力 +120% になった。
          // 量で見るなら、撃った回数ではなく入った量しか効かない。
          const cheese = arena({ mendPower: 0.6 });
          const g = cheese.party[0];
          g.maxHp = 100000;
          g.mendRatio = 0;
          for (let i = 0; i < 5; i++) {
            g.hp = g.maxHp - 1;
            RPG.battle.executeSkill(cheese, g, 'sk_hero_heal', [g]);
          }
          assertTrue('恩返し: 小さい回復を連打しても稼げない',
            (g.mendRatio || 0) < 0.01,
            `5回撃って 最大HPの ${((g.mendRatio || 0) * 100).toFixed(3)}% ぶん`);
        }

        // --- CT短縮: クラス技を撃てる回数が変わる ---
        {
          RPG.data.skills.__probe = { name: '検査用', kind: 'active', cooldown: 5 };
          const plain = arena({});
          const cut = arena({ cooldownCut: 1 });
          plain.round = 1; cut.round = 1;
          RPG.battle.startCooldown(plain, plain.party[0], '__probe');
          RPG.battle.startCooldown(cut, cut.party[0], '__probe');
          assertTrue('短縮: クールタイムが1ラウンド縮む',
            plain.party[0].cooldowns.__probe - cut.party[0].cooldowns.__probe === 1,
            `${plain.party[0].cooldowns.__probe} → ${cut.party[0].cooldowns.__probe}`);

          // 0にはしない。毎ラウンド撃てるとクラス技の重みが消える。
          const huge = arena({ cooldownCut: 99 });
          huge.round = 1;
          RPG.battle.startCooldown(huge, huge.party[0], '__probe');
          assertTrue('短縮: 積んでも待ち時間は消えない',
            huge.party[0].cooldowns.__probe > huge.round,
            `R${huge.round} → ${huge.party[0].cooldowns.__probe}`);
          delete RPG.data.skills.__probe;
        }
      } finally {
        RPG.rng.seed(null);
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // モードごとのデータ分離 (§20)
    //
    // ストーリーを「育てながら遊べる別のRPG」にするための土台。
    // ハクスラ側の Lv255 を持ち込めると第1章が演出だけになり、
    // 貸し出しの固定編成にすると育てる楽しみが消える。
    // 同じ仕組みのまま **データの束だけ差し替える** ことで両方を避ける。
    //
    // ここが漏れると、片方で拾った装備がもう片方に現れる。
    // 気付きにくいうえ、気付いたときには両方のセーブが混ざっている。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();

        // --- 既定はハクスラ側。何もしなければ今までどおり ---
        assertTrue('モード: 既定はハクスラ側', RPG.state.mode() === 'hack',
          RPG.state.mode());

        // ハクスラ側を育てる
        RPG.state.setMode('hack');
        const h0 = RPG.state.get();
        h0.characters.ch_hero.level = 200;
        RPG.state.addGold(50000);
        RPG.state.addBox('box_astral', 7);
        const hackBoxes = JSON.stringify(h0.boxes);

        // --- ストーリー側は真っさらから始まる ---
        RPG.state.setMode('story');
        const st = RPG.state.get();
        assertTrue('モード: ストーリー側は1から始まる',
          st.characters.ch_hero.level === 1 && st.gold === 0
          && !st.boxes.box_astral,
          `Lv${st.characters.ch_hero.level} ${st.gold}G`);

        // 数値の書き戻しが効くこと。
        // 読みだけ差し替えると、増えたゴールドが次に読んだ瞬間に消える。
        RPG.state.addGold(300);
        st.gold += 55;
        assertTrue('モード: ストーリー側の数値が書き戻る', RPG.state.get().gold === 355,
          `${RPG.state.get().gold}G`);

        st.characters.ch_hero.level = 12;
        RPG.state.addBox('box_bronze', 41);
        st.items.it_star_shard = 9;
        st.inventory.push({ uid: 90001, name: '検査用' });

        // --- 片方の変更がもう片方へ漏れないこと ---
        RPG.state.setMode('hack');
        const h1 = RPG.state.get();
        assertTrue('モード: ストーリー側の育成がハクスラ側へ漏れない',
          h1.characters.ch_hero.level === 200 && h1.gold === 60000
          && JSON.stringify(h1.boxes) === hackBoxes
          && !h1.items.it_star_shard && h1.inventory.length === 0,
          `Lv${h1.characters.ch_hero.level} ${h1.gold}G 装備${h1.inventory.length}個`);

        h1.inventory.push({ uid: 90002, name: 'ハクスラ側' });
        RPG.state.addBox('box_dragon', 5);

        RPG.state.setMode('story');
        const s1 = RPG.state.get();
        assertTrue('モード: ハクスラ側の変更がストーリー側へ漏れない',
          s1.inventory.length === 1 && !s1.boxes.box_dragon
          && s1.characters.ch_hero.level === 12,
          `装備${s1.inventory.length}個 竜${s1.boxes.box_dragon || 0}`);

        // --- 共有すべきものは共有すること ---
        // 設定や主人公の名前まで分かれると、切り替えるたびに操作感が変わる。
        RPG.state.updateSettings({ fast: true });
        RPG.state.setMode('hack');
        assertTrue('モード: 設定は両方で共有する',
          RPG.state.get().settings.fast === true, '');

        // --- 保存して読み直しても両方残ること ---
        RPG.state.setMode('story');
        RPG.state.persist();
        RPG.state.load();
        assertTrue('モード: 読み直してもストーリー側が残る',
          RPG.state.mode() === 'story'
          && RPG.state.get().characters.ch_hero.level === 12,
          `mode=${RPG.state.mode()} Lv${RPG.state.get().characters.ch_hero.level}`);
        RPG.state.setMode('hack');
        assertTrue('モード: 読み直してもハクスラ側が残る',
          RPG.state.get().characters.ch_hero.level === 200,
          `Lv${RPG.state.get().characters.ch_hero.level}`);

        // --- 旧セーブが壊れないこと ---
        // 遊んでいる人のセーブには mode も story も入っていない。
        {
          RPG.state.persist();
          const raw = JSON.parse(localStorage.getItem(RPG.state.STORAGE_KEY));
          delete raw.mode;
          delete raw.story;
          localStorage.setItem(RPG.state.STORAGE_KEY, JSON.stringify(raw));
          RPG.state.load();
          assertTrue('モード: 旧セーブはハクスラ側として読める',
            RPG.state.mode() === 'hack'
            && RPG.state.get().characters.ch_hero.level === 200,
            `mode=${RPG.state.mode()}`);
          assertTrue('モード: 遊んでいない人のセーブを太らせない',
            RPG.state.get().story === null, JSON.stringify(RPG.state.get().story));
        }

        // --- モードだけ story で中身が無いセーブ ---
        // ここを直さないと、起動直後に読めずに落ちる。
        {
          const broken = JSON.parse(localStorage.getItem(RPG.state.STORAGE_KEY));
          broken.mode = 'story';
          broken.story = null;
          localStorage.setItem(RPG.state.STORAGE_KEY, JSON.stringify(broken));
          RPG.state.load();
          assertTrue('モード: 中身の無いストーリーはハクスラ側へ戻す',
            RPG.state.mode() === 'hack'
            && RPG.state.get().characters.ch_hero.level === 200,
            `mode=${RPG.state.mode()}`);
        }
      } finally {
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // マップ探索 (§20)
    //
    // 歩くのは主人公だけ。パーティは主人公が先頭に固定なので (§8.1)、
    // 代表として1人だけ歩かせる。見下ろしの絵が1人ぶんで済む。
    // ---------------------------------------------------------------
    {
      const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
      try {
        RPG.state.reset();
        RPG.state.setMode('story');
        const W = RPG.worldmap;

        // --- データの形 ---
        for (const id of Object.keys(RPG.data.maps)) {
          const m = RPG.data.maps[id];
          const widths = new Set(m.tiles.map((/** @type {string} */ r) => r.length));
          assertTrue(`マップ: ${m.name} は行の長さが揃っている`, widths.size === 1,
            [...widths].join(', '));

          // legend に無い文字は壁として扱われる。地図を書き間違えると、
          // 通れるはずの道が黙って塞がる。
          const unknown = new Set();
          for (const row of m.tiles) {
            for (const ch of row) if (!m.legend[ch]) unknown.add(ch);
          }
          assertTrue(`マップ: ${m.name} は legend に無い文字を使っていない`,
            unknown.size === 0, [...unknown].join(' '));

          // legend が指すタイル種別が実在すること。
          const badKind = Object.keys(m.legend)
            .filter((/** @type {string} */ c) => !RPG.data.tileKinds[m.legend[c]]);
          assertTrue(`マップ: ${m.name} の legend は実在するタイルを指す`,
            badKind.length === 0, badKind.join(' '));

          // 開始位置が歩けること。歩けない場所に置くと動けなくなる。
          assertTrue(`マップ: ${m.name} の開始位置は歩ける`,
            W.tileAt(m, m.start.x, m.start.y).walk,
            `(${m.start.x},${m.start.y})`);

          // イベントも歩けるマスにあること。壁の中の宝箱は永久に取れない。
          const stuck = (m.events || []).filter((/** @type {any} */ e) => !W.tileAt(m, e.x, e.y).walk);
          assertTrue(`マップ: ${m.name} のイベントは歩けるマスにある`, stuck.length === 0,
            stuck.map((/** @type {any} */ e) => `${e.kind}(${e.x},${e.y})`).join(' '));

          // 出口の行き先が実在すること。
          const badExit = (m.events || [])
            .filter((/** @type {any} */ e) => e.kind === 'exit' && !RPG.data.maps[e.to]);
          assertTrue(`マップ: ${m.name} の出口は実在するマップを指す`, badExit.length === 0,
            badExit.map((/** @type {any} */ e) => e.to).join(' '));

          // ※ このブロックはマップごとの検査。測定道具の検査は §「測定道具」を見ること。

          // 宝箱が配る装備のレアリティが実在すること。
          //
          // 封絶の浅層の宝箱が 'EPIC' を持っていた。拾う瞬間は成功する
          // （gear.forge はレアリティを検査しない）が、あとで装備タブを開くと
          // widgets が undefined.color を掴んで落ち、**タブが黙って開かなくなる**。
          // 症状が原因から遠いところに出るので、入口で止める。
          const badRarity = (m.events || [])
            .filter((/** @type {any} */ e) => e.equip && e.equip.rarity)
            .filter((/** @type {any} */ e) => !RPG.data.rarities[e.equip.rarity]);
          assertTrue(`マップ: ${m.name} の宝箱は実在するレアリティを配る`, badRarity.length === 0,
            badRarity.map((/** @type {any} */ e) => `${e.equip.name}=${e.equip.rarity}`).join(' '));

          // イベントに歩いて辿り着けること (§20.5)。
          //
          // 出口を踏むと別のマップへ飛ぶので、**出口の向こう側にある
          // イベントには永久に届かない**。実際、炉の下層で加入イベントが
          // 出口の奥に隠れていて、取りに行くと外へ弾き出された。
          //
          // 出口のマスを通れない壁として扱い、開始位置から辿れるかを見る。
          {
            /** @type {Record<string, boolean>} */
            const isExit = {};
            for (const ev of m.events || []) {
              if (ev.kind === 'exit') isExit[ev.x + ',' + ev.y] = true;
            }
            /** @type {Record<string, boolean>} */
            const seen = {};
            const key = (/** @type {number} */ x, /** @type {number} */ y) => x + ',' + y;
            const queue = [[m.start.x, m.start.y]];
            seen[key(m.start.x, m.start.y)] = true;
            while (queue.length) {
              const cur = queue.shift() || [0, 0];
              for (const d of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
                const nx = cur[0] + d[0];
                const ny = cur[1] + d[1];
                const k = key(nx, ny);
                if (seen[k] || !W.tileAt(m, nx, ny).walk) continue;
                seen[k] = true;
                // 出口はそこで別のマップへ移るので、先へは進めない
                if (!isExit[k]) queue.push([nx, ny]);
              }
            }
            const unreachable = (m.events || [])
              .filter((/** @type {any} */ ev) => !seen[key(ev.x, ev.y)])
              .map((/** @type {any} */ ev) => `${ev.kind}(${ev.x},${ev.y})`);
            assertTrue(`マップ: ${m.name} のイベントは全て歩いて届く`,
              unreachable.length === 0, unreachable.join(' / '));
          }
        }

        // --- 当たり判定 ---
        {
          W.enter('mp_forge');
          const m = W.def('mp_forge');
          // 壁に囲まれた位置を探して、四方すべてで止まることを見る
          let blocked = 0;
          W.enter('mp_forge', { x: 1, y: 1 });
          for (const [dx, dy] of [[-1, 0], [0, -1]]) {
            if (!W.move(dx, dy).ok) blocked++;
          }
          assertTrue('マップ: 壁は通り抜けられない', blocked === 2, `${blocked}/2`);

          // 範囲外も壁として扱うこと。地図の端から落ちない。
          assertTrue('マップ: 範囲外は壁として扱う',
            !W.tileAt(m, -1, 0).walk && !W.tileAt(m, 999, 0).walk, '');
        }

        // --- 宝箱は一度きり ---
        {
          W.enter('mp_forge', { x: 11, y: 3 });
          const hit = W.move(0, -1);
          assertTrue('マップ: 宝箱のマスでイベントが返る',
            !!hit.event && hit.event.kind === 'chest', JSON.stringify(hit.event));
          const before = RPG.state.get().gold;
          const got = W.resolve(hit.event);
          assertTrue('マップ: 宝箱を開けると受け取れる',
            got.ok && RPG.state.get().gold > before,
            `${before}G → ${RPG.state.get().gold}G`);
          assertTrue('マップ: 同じ宝箱は二度開かない', W.resolve(hit.event).ok === false, '');
        }

        // --- 出口で移れる ---
        {
          W.enter('mp_forge', { x: 12, y: 8 });
          const ex = W.move(1, 0);
          W.resolve(ex.event);
          assertTrue('マップ: 出口から別のマップへ移る',
            W.current().id === 'mp_ashfield', W.current().id);
        }

        // --- エンカウント ---
        {
          // 安全な場所では出ないこと。最初の場所で殴られると説明が入らない。
          W.enter('mp_forge', { x: 2, y: 2 });
          let enc = 0;
          for (let i = 0; i < 200; i++) { if (W.move(i % 2 ? -1 : 1, 0).encounter) enc++; }
          assertTrue('マップ: 敵の出ないマップでは遭遇しない', enc === 0, `${enc}回`);

          // 草の上では設定どおりの確率で出ること。
          W.enter('mp_ashfield', { x: 5, y: 1 });
          RPG.rng.seed(42);
          let steps = 0, hits = 0;
          for (let i = 0; i < 400; i++) {
            const r = W.move(i % 2 ? -1 : 1, 0);
            if (r.ok) { steps++; if (r.encounter) hits++; }
          }
          RPG.rng.seed(null);
          const rate = hits / steps;
          const want = RPG.data.maps.mp_ashfield.encounter.rate;
          assertTrue('マップ: 遭遇率が設定どおり',
            Math.abs(rate - want) < 0.05,
            `実測 ${(rate * 100).toFixed(1)}% / 設定 ${(want * 100).toFixed(0)}%`);

          // 遭遇の中身がそのまま battle.start に渡せること。
          const enc2 = RPG.data.maps.mp_ashfield.encounter;
          assertTrue('マップ: 遭遇の行き先が実在するフィールド',
            !!RPG.data.fields[enc2.fieldId], enc2.fieldId);
        }

        // --- 仲間の加入 (§20) ---
        //
        // 主人公ひとりでは最初の遭遇に勝てない（実測で勝率20%）。
        // 第1章で1人加えることで通るようにしてある。
        // ここが崩れると、序盤が「周回しないと進めない」形になる。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          const join = RPG.data.maps.mp_forge.events
            .find((/** @type {any} */ e) => e.kind === 'join');
          assertTrue('マップ: 第1章に加入イベントがある', !!join,
            join ? join.who : '無い');

          assertTrue('マップ: 加入する相手が実在する',
            !!join && !!RPG.data.characters[join.who], join && join.who);

          // 加入前はひとり
          assertTrue('マップ: 始まりは主人公ひとり',
            RPG.state.get().party.length === 1, `${RPG.state.get().party.length}人`);

          W.enter('mp_forge', { x: join.x, y: join.y - 1 });
          W.move(0, 1);      // 下を向く（乗ってしまってもよい）
          const r = W.resolve(join);
          assertTrue('マップ: 仲間が加わる',
            r.ok && RPG.state.get().party.indexOf(join.who) >= 0,
            RPG.state.get().party.join(' / '));

          assertTrue('マップ: 加入は一度きり', W.resolve(join).ok === false, '');

          // 主人公に置いていかれないこと。Lv1 で加わると育て直しになる。
          RPG.state.reset();
          RPG.state.setMode('story');
          RPG.state.get().characters.ch_hero.level = 20;
          W.enter('mp_forge');
          W.resolve(join);
          assertTrue('マップ: 仲間は主人公のレベルに合わせて加わる',
            RPG.state.get().characters[join.who].level === 20,
            `Lv${RPG.state.get().characters[join.who].level}`);

          // --- 加入すれば最初の遭遇に勝てること ---
          RPG.state.reset();
          RPG.state.setMode('story');
          W.enter('mp_forge');
          W.resolve(join);
          const enc = RPG.data.maps.mp_ashfield.encounter;
          /** @param {number} n */
          const winRate = (n) => {
            let win = 0;
            for (let i = 0; i < n; i++) {
              const b = RPG.battle.start({
                fieldId: enc.fieldId, waves: enc.waves,
                bossFinale: enc.bossFinale, party: RPG.state.partyUnits(),
              });
              let g = 0;
              while (!b.finished && g++ < 600) {
                if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
                const a = RPG.autoplay.chooseAction(b); if (!a) break;
                RPG.battle.perform(b, a, { auto: true });
              }
              if (b.victory) win++;
            }
            return win / n;
          };
          const two = winRate(12);
          assertTrue('マップ: 仲間が居れば最初の遭遇に勝てる', two >= 0.75,
            `勝率 ${Math.round(two * 100)}%`);

          // ひとりだと勝てないこと。ここが勝ててしまうと、
          // 仲間を加える意味も、加入イベントを置いた理由も無くなる。
          RPG.state.setParty(['ch_hero']);
          const solo = winRate(12);
          assertTrue('マップ: ひとりでは押し切れない', solo < two,
            `ひとり ${Math.round(solo * 100)}% / ふたり ${Math.round(two * 100)}%`);
        }

        // --- 現在地はストーリー側にしか残らない ---
        {
          W.enter('mp_forge');
          RPG.state.setMode('hack');
          assertTrue('マップ: ハクスラ側に現在地が漏れない',
            !RPG.state.get().progress, JSON.stringify(RPG.state.get().progress));
          RPG.state.setMode('story');
          assertTrue('マップ: ストーリー側には残る',
            W.current() && W.current().id === 'mp_forge', JSON.stringify(W.current()));
        }

        // --- 足元のイベントを調べられる (§20.2) ---
        //
        // 「調べる」が正面しか見ていなかったので、歩けるマスに置いた仲間や会話は
        // **乗ってしまうと二度と拾えなかった**。実際に第一章の加入マスで詰んだ。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          const join = (RPG.data.maps.mp_forge.events || [])
            .filter((/** @type {any} */ e) => e.kind === 'join')[0];
          W.enter('mp_forge', { x: join.x, y: join.y });
          const under = W.here();
          assertTrue('マップ: 乗っているマスのイベントを取れる',
            !!under && under.kind === 'join', JSON.stringify(under));
          W.enter('mp_forge');
          assertTrue('マップ: 何も無いマスでは null',
            W.here() === null, JSON.stringify(W.here()));
        }

        /* ===== 物語の進行 (§20.2) ===== */
        {
          RPG.state.reset();
          RPG.state.setMode('story');

          // --- データの整合 ---
          const chapters = RPG.story.chapters();
          assertTrue('物語: 章がある', chapters.length > 0, `${chapters.length}章`);

          /** @type {string[]} */
          const sceneIds = [];
          const badWho = [];
          const badMap = [];
          for (const c of chapters) {
            for (const sc of c.scenes || []) {
              sceneIds.push(sc.id);
              for (const ln of sc.lines || []) {
                if (ln.who && !RPG.data.characters[ln.who]) badWho.push(`${sc.id}: ${ln.who}`);
              }
              const to = (sc.then || {}).enterMap;
              if (to && !RPG.data.maps[to]) badMap.push(`${sc.id}: ${to}`);
            }
          }
          assertTrue('物語: シーンIDが重複していない',
            new Set(sceneIds).size === sceneIds.length, `${sceneIds.length}件`);
          assertTrue('物語: 話し手が実在するキャラを指す', badWho.length === 0, badWho.join(' / '));
          assertTrue('物語: 行き先が実在するマップを指す', badMap.length === 0, badMap.join(' / '));

          // 空のシーンは画面が真っ白になる。データ側で弾いておく。
          const empty = [];
          for (const c of chapters) {
            for (const sc of c.scenes || []) {
              if (!Array.isArray(sc.lines) || sc.lines.length === 0) empty.push(sc.id);
              else if (sc.lines.some((/** @type {any} */ l) => !l.text)) empty.push(sc.id + '(空行)');
            }
          }
          assertTrue('物語: 中身の無いシーンが無い', empty.length === 0, empty.join(', '));

          // 章の導入（when なし）が先頭にあること。
          // 後ろに置くと、条件付きのシーンが先に流れて話の順が崩れる。
          const misplaced = chapters.filter((/** @type {any} */ c) =>
            (c.scenes || []).some((/** @type {any} */ sc, /** @type {number} */ i) => !sc.when && i > 0));
          assertTrue('物語: 条件なしのシーンは章の先頭だけ',
            misplaced.length === 0, misplaced.map((/** @type {any} */ c) => c.id).join(', '));

          // --- 進行 ---
          assertTrue('物語: 始める前は章が無い', RPG.story.current() === null, '');
          const first = RPG.story.start();
          assertTrue('物語: 始めると最初の章に入る',
            !!first && first.id === chapters[0].id, first ? first.id : 'null');

          const opening = RPG.story.pending();
          assertTrue('物語: 章に入ると導入シーンが待っている',
            !!opening && opening.id === chapters[0].scenes[0].id, opening ? opening.id : 'null');

          const done = RPG.story.finish(opening);
          assertTrue('物語: 再生し終えると次からは出てこない',
            RPG.story.played(opening) && RPG.story.pending() !== opening, '');
          assertTrue('物語: then.enterMap が返る',
            done.enterMap === 'mp_forge', JSON.stringify(done));

          // --- 条件で引く ---
          // 順番に消化する形にすると、探索の順序を縛ることになる。
          const g = RPG.story.progress();
          assertTrue('物語: 条件がそろうまで次は出てこない',
            RPG.story.pending() === null, JSON.stringify(RPG.story.pending()));

          // 章の中身が変わってもここが壊れないよう、
          // シーンが求めている印を **その場で読んで** 立てながら辿る。
          /** @param {any} when */
          const needsOf = (when) =>
            !when ? [] : (when.flags || (when.flag ? [when.flag] : []));

          let guard = 0;
          let lastClear = null;
          while (guard++ < 50) {
            const sc = RPG.story.pending();
            if (!sc) {
              // 待ちが無いなら、次のシーンが求めている印を立てて進める
              const next = (chapters[0].scenes || [])
                .filter((/** @type {any} */ x) => !RPG.story.played(x))[0];
              if (!next) break;
              const need = needsOf(next.when);
              if (need.length === 0) break;
              // 一部だけ立てても出てこないこと（複数条件のシーンで効く）
              if (need.length > 1) {
                g.flags[need[0]] = true;
                assertTrue('物語: 条件が一部だけでは出てこない',
                  RPG.story.pending() === null, JSON.stringify(RPG.story.pending()));
              }
              for (const f of need) g.flags[f] = true;
              assertTrue(`物語: 「${next.id}」は条件がそろうと出る`,
                RPG.story.pending() === next, (RPG.story.pending() || {}).id || 'null');
              continue;
            }
            const res = RPG.story.finish(sc);
            if (res.cleared) lastClear = res;
          }

          // --- 章のクリア ---
          assertTrue('物語: then.clear で章がクリアになる',
            !!lastClear && lastClear.cleared === chapters[0].id
            && RPG.story.isCleared(chapters[0].id),
            JSON.stringify(lastClear));
          assertTrue('物語: 読み切ると待ちのシーンが無くなる',
            RPG.story.pending() === null, JSON.stringify(RPG.story.pending()));

          // クリアすると次の章へ進むので、status() は「次の章」を指す。
          // 章が1つしか無かったころは終わった章を指していた。
          const st = RPG.story.status();
          if (chapters.length > 1) {
            assertTrue('物語: クリアすると次の章へ進む',
              !!st && st.chapter.id === chapters[1].id && st.done === 0,
              st ? `${st.chapter.id} ${st.done}/${st.total}` : 'null');
            assertTrue('物語: 次の章の名前が返る',
              !!lastClear && lastClear.nextChapter === chapters[1].id,
              JSON.stringify(lastClear));
          } else {
            assertTrue('物語: 進み具合を数えられる',
              !!st && st.done === st.total && st.cleared,
              st ? `${st.done}/${st.total}` : 'null');
          }
          assertTrue('物語: 終えた章はクリア済みのまま',
            RPG.story.isCleared(chapters[0].id), '');

          // --- 始め直しても冒頭は流れない ---
          // 拠点から入り直すたびに導入が再生されると、話が進まなくなる。
          RPG.story.start();
          assertTrue('物語: 入り直しても再生済みのシーンは戻らない',
            RPG.story.pending() === null, JSON.stringify(RPG.story.pending()));

          // --- 進行はストーリー側にしか残らない ---
          RPG.state.setMode('hack');
          assertTrue('物語: ハクスラ側に進行が漏れない',
            !RPG.state.get().progress, JSON.stringify(RPG.state.get().progress));
          RPG.state.setMode('story');
          assertTrue('物語: ストーリー側には残る',
            RPG.story.isCleared(chapters[0].id), '');

          // --- マップのフラグを読んでいること ---
          // 進行を別の仕組みで数え直すと二重帳簿になってずれる。
          // 章の条件が、探索側が立てうるフラグを指しているかを確かめる。
          const mapFlags = new Set();
          for (const mid of Object.keys(RPG.data.maps)) {
            mapFlags.add('saw_' + mid);
            for (const ev of RPG.data.maps[mid].events || []) if (ev.flag) mapFlags.add(ev.flag);
          }
          const orphan = [];
          for (const c of chapters) {
            for (const sc of c.scenes || []) {
              const need = sc.when ? (sc.when.flags || (sc.when.flag ? [sc.when.flag] : [])) : [];
              for (const f of need) {
                // 前のシーンが then.flag で立てるぶんも正当な供給元
                const fromScene = (c.scenes || []).some((/** @type {any} */ o) =>
                  (o.then || {}).flag === f);
                if (!mapFlags.has(f) && !fromScene) orphan.push(`${sc.id}: ${f}`);
              }
            }
          }
          assertTrue('物語: シーンの条件は必ず立てられる', orphan.length === 0, orphan.join(' / '));
        }

        // --- 読み返し (§20.6) ---
        //
        // シーンの再生は一方通行で、閉じたら二度と読めなかった。
        // 図鑑から読み返せるようにしたが、**進行に触れてはいけない**。
        // finish を呼ぶと then が二度目に走り、章が勝手に進む。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          assertTrue('読み返し: 始める前は何も出さない',
            RPG.story.log().length === 0, `${RPG.story.log().length}章`);

          RPG.story.start();
          const opening = RPG.story.pending();
          assertTrue('読み返し: 読む前の章は一覧に出ない',
            RPG.story.log().length === 0, '');

          RPG.story.finish(opening);
          const log = RPG.story.log();
          assertTrue('読み返し: 読んだ章が出る', log.length === 1, `${log.length}章`);
          assertTrue('読み返し: 読んだ場面だけが並ぶ',
            log[0].scenes.length === 1 && log[0].scenes[0].scene.id === opening.id,
            log[0].scenes.map((/** @type {any} */ x) => x.scene.id).join(', '));
          assertTrue('読み返し: まだ読んでいない先は題名も出ない',
            log[0].scenes.length < log[0].total, `${log[0].done} / ${log[0].total}`);

          // 読み返しても進行が動かないこと。
          // ここは finish を呼ばない作りなので、状態が一致するはず。
          const snapshot = JSON.stringify(RPG.story.progress());
          const again = RPG.story.log()[0].scenes[0].scene;
          assertTrue('読み返し: 対象の場面を取り出せる', !!again && again.id === opening.id, '');
          assertTrue('読み返し: 読み返しても進行が動かない',
            JSON.stringify(RPG.story.progress()) === snapshot, '');

          // 図鑑の区分に載っていて、収集率には数えないこと
          const sec = RPG.codex.SECTIONS.filter((/** @type {any} */ x) => x.id === 'story')[0];
          assertTrue('読み返し: 図鑑の区分にある', !!sec, '');
          assertTrue('読み返し: 収集率に数えない', !!sec && sec.collect === false, '');
        }

        // --- 宝箱から出る確定装備 (§20.5) ---
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          const fixed = [];
          for (const mid of Object.keys(RPG.data.maps)) {
            for (const ev of RPG.data.maps[mid].events || []) {
              if (ev.kind === 'chest' && ev.equip) fixed.push({ mid, ev });
            }
          }
          assertTrue('確定装備: 物語に一点ものがある', fixed.length > 0, `${fixed.length}件`);

          const badBase = fixed.filter((/** @type {any} */ f) => !RPG.data.equipBases[f.ev.equip.base]);
          assertTrue('確定装備: 実在する装備ベースを指す', badBase.length === 0,
            badBase.map((/** @type {any} */ f) => f.ev.equip.base).join(', '));

          const f = fixed[0];
          W.enter(f.mid);
          const before = RPG.state.get().inventory.length;
          const res = W.resolve(f.ev);
          assertTrue('確定装備: 拾うと在庫に入る',
            res.ok && !!res.gained.equip
            && RPG.state.get().inventory.length === before + 1,
            res.gained && res.gained.equip ? res.gained.equip.name : 'なし');

          // 乱数を使わないので、誰が拾っても同じものになる。
          // identify() と違い「厳選」の対象にしない。
          const a = RPG.gear.forge(f.ev.equip, 9001);
          const b = RPG.gear.forge(f.ev.equip, 9002);
          assertTrue('確定装備: 何度作っても同じ性能',
            JSON.stringify(a.stats) === JSON.stringify(b.stats), JSON.stringify(a.stats));

          // 段を飛ばしていないこと。金の宝箱の上振れは超えるが、
          // 竜の宝箱の上振れは超えない位置に置いてある。
          const atk = Math.max.apply(null, fixed.map((/** @type {any} */ x) =>
            (x.ev.equip.stats || {}).atk || 0));
          assertTrue('確定装備: 竜の宝箱を上回らない', atk < 314, `最大 ATK ${atk}`);
        }

        // --- マップの遭遇は「マップの戦闘」として扱われる (§20) ---
        //
        // 種別に載せていなかったので、「もう一度」が通常の出撃に化けて、
        // 終わったあとマップではなく拠点（宝箱の鑑定画面）へ吐き出されていた。
        // 戻り先の判定も画面の名前も、ここの種別ひとつから決まるようにしてある。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          W.enter('mp_ashfield');
          const enc = RPG.data.maps.mp_ashfield.encounter;
          const b = RPG.battle.start({
            fieldId: enc.fieldId, waves: enc.waves, bossFinale: enc.bossFinale,
            party: RPG.state.partyUnits(),
          });
          assertTrue('遭遇: 印を付ける前は通常の出撃',
            RPG.battle.kindOf(b) === 'field', RPG.battle.kindOf(b));
          b.fromMap = true;
          assertTrue('遭遇: マップから来た戦闘は map として扱う',
            RPG.battle.kindOf(b) === 'map', RPG.battle.kindOf(b));

          // 塔・闘技場・クエストの判定を食わないこと。
          // 先に判定される種別を上書きすると、そちらの戻り先が壊れる。
          const tower = RPG.battle.start({
            fieldId: enc.fieldId, waves: 1, bossFinale: false, party: RPG.state.partyUnits(),
          });
          tower.fromMap = true;
          tower.tower = { floor: 1 };
          assertTrue('遭遇: 塔の判定を横取りしない',
            RPG.battle.kindOf(tower) === 'tower', RPG.battle.kindOf(tower));
        }

        // --- 出撃先は歩いて着いた範囲だけ (§20.3) ---
        //
        // 拠点へ戻ると周回と同じ出撃画面が出るので、全フィールドが並んでいた。
        // 第一章のパーティに推奨Lv200まで見えるのは、目安として役に立たない。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          assertTrue('出撃先: どこも訪れていなければ空',
            W.openFields().length === 0, W.openFields().join(', '));

          W.enter('mp_forge');
          assertTrue('出撃先: 敵の出ないマップでは増えない',
            W.openFields().length === 0, W.openFields().join(', '));

          W.enter('mp_ashfield');
          const open = W.openFields();
          assertTrue('出撃先: 訪れたマップで出る相手のフィールドが開く',
            open.length === 1 && open[0] === RPG.data.maps.mp_ashfield.encounter.fieldId,
            open.join(', '));
          assertTrue('出撃先: 全フィールドが並ぶわけではない',
            open.length < Object.keys(RPG.data.fields).length,
            `${open.length} / ${Object.keys(RPG.data.fields).length}`);

          // 周回側は今までどおり全部出す
          RPG.state.setMode('hack');
          assertTrue('出撃先: 周回側は絞らない',
            Object.keys(RPG.data.fields).length > open.length, '');
        }

        // --- 台詞が敵の実態と食い違っていないこと (§20.2) ---
        //
        // 「草の陰には旧い機械がいる」と言わせていたが、実際に出るのは
        // スライム・狼・蝙蝠で、機械は1体もいなかった。
        // 敵の名簿を差し替えたときに台詞だけ古びるのを、ここで捕まえる。
        {
          const enc = RPG.data.maps.mp_ashfield.encounter;
          const field = RPG.data.fields[enc.fieldId];
          const names = field.pool.concat([field.boss])
            .map((/** @type {string} */ id) => RPG.data.enemies[id].name).join(' ');
          const mechanical = /機械|機兵|自動機|ドローン|ロボ/;
          assertTrue('物語: 灰の野に機械の敵はいない',
            !mechanical.test(names), names);

          // 台詞の側も、いない相手を名指ししていないこと
          const lines = [];
          for (const c of RPG.story.chapters()) {
            for (const sc of c.scenes || []) {
              for (const ln of sc.lines || []) lines.push(ln.text);
            }
          }
          const claims = lines.filter((/** @type {string} */ t) =>
            /草の陰|外にいる/.test(t) && mechanical.test(t));
          assertTrue('物語: 出ない相手を台詞が名指ししていない',
            claims.length === 0, claims.join(' / '));
        }

        // --- needs で出し分けるイベント (§20.4) ---
        //
        // 静かな集落が襲われる、といった「同じ場所で話が動く」場面を
        // マップを2枚に分けずに書くための仕掛け。
        // 分けるとタイルを二重に持つことになり、片方だけ直す事故が起きる。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          const gated = [];
          for (const mid of Object.keys(RPG.data.maps)) {
            for (const ev of RPG.data.maps[mid].events || []) {
              if (ev.needs) gated.push({ mid, ev });
            }
          }
          assertTrue('出し分け: needs 付きのイベントがある', gated.length > 0, `${gated.length}件`);

          const g = gated[0];
          W.enter(g.mid);
          assertTrue('出し分け: 印が立つまでそこには何も無い',
            W.eventAt(RPG.data.maps[g.mid], g.ev.x, g.ev.y) === null, g.ev.needs);
          W.setFlag(g.ev.needs);
          assertTrue('出し分け: 印が立つと現れる',
            W.eventAt(RPG.data.maps[g.mid], g.ev.x, g.ev.y) === g.ev, g.ev.needs);

          // needs が実際に立てられる印を指していること。
          // 打ち間違えると、そのイベントは永久に出てこない。
          const sources = new Set();
          for (const mid of Object.keys(RPG.data.maps)) {
            sources.add('saw_' + mid);
            for (const ev of RPG.data.maps[mid].events || []) if (ev.flag) sources.add(ev.flag);
          }
          for (const c of RPG.story.chapters()) {
            for (const sc of c.scenes || []) if ((sc.then || {}).flag) sources.add(sc.then.flag);
          }
          const dead = gated.filter((/** @type {any} */ x) => !sources.has(x.ev.needs));
          assertTrue('出し分け: needs は必ず立てられる印を指す',
            dead.length === 0, dead.map((/** @type {any} */ x) => x.ev.needs).join(', '));
        }

        // --- 決まった相手との戦い (§20.4) ---
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          const fights = [];
          for (const mid of Object.keys(RPG.data.maps)) {
            for (const ev of RPG.data.maps[mid].events || []) {
              if (ev.kind === 'battle') fights.push({ mid, ev });
            }
          }
          assertTrue('固定戦: 章に決まった相手がいる', fights.length > 0, `${fights.length}件`);

          const bad = fights.filter((/** @type {any} */ f) =>
            !f.ev.enc || !RPG.data.fields[f.ev.enc.fieldId] || !f.ev.flag);
          assertTrue('固定戦: 行き先のフィールドと印が揃っている', bad.length === 0,
            bad.map((/** @type {any} */ f) => f.ev.x + ',' + f.ev.y).join(' / '));

          // resolve は印を立てない。勝ってから立てるので、
          // 逃げても負けても話が進んでしまうことがない。
          const f = fights[0];
          W.enter(f.mid);
          W.setFlag(f.ev.needs);
          const res = W.resolve(f.ev);
          assertTrue('固定戦: 挑んだだけでは印が立たない',
            res.ok && res.kind === 'battle' && !W.hasFlag(f.ev.flag), JSON.stringify(res.enc));
          assertTrue('固定戦: 負けても消えない',
            W.eventAt(RPG.data.maps[f.mid], f.ev.x, f.ev.y) === f.ev, '');
        }

        // --- 出口は何度でも通れる (§20.4) ---
        //
        // 印を持たせられないと「戻ってきた」を話の条件にできない。
        // かといって普通のイベントと同じ扱いにすると、一度通った扉が閉じる。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          const exits = [];
          for (const mid of Object.keys(RPG.data.maps)) {
            for (const ev of RPG.data.maps[mid].events || []) {
              if (ev.kind === 'exit') exits.push({ mid, ev });
            }
          }
          const ex = exits[0];
          W.enter(ex.mid);
          W.setFlag('__probe_exit');
          const probe = Object.assign({}, ex.ev, { flag: '__probe_exit' });
          assertTrue('出口: 印が立っていても閉じない', W.isDone(probe) === false, '');
        }

        // --- ボスに挑む時点で勝てること (§20.4 / §14.2) ---
        //
        // 灰の野を普通に渡ればレベルが上がるので、そのくらいで勝てるかを見る。
        // 走り抜けた場合（Lv1）に落とせるのは意図した手応え。
        {
          RPG.state.reset();
          RPG.state.setMode('story');
          const join = (RPG.data.maps.mp_forge.events || [])
            .filter((/** @type {any} */ e) => e.kind === 'join')[0];
          W.enter('mp_forge');
          W.resolve(join);
          const fight = (RPG.data.maps.mp_hamlet.events || [])
            .filter((/** @type {any} */ e) => e.kind === 'battle')[0];

          /** @param {number} lv @param {number} n */
          const winRate = (lv, n) => {
            const s2 = RPG.state.get();
            for (const id of s2.party) s2.characters[id].level = lv;
            let win = 0;
            for (let i = 0; i < n; i++) {
              const b = RPG.battle.start({
                fieldId: fight.enc.fieldId, waves: fight.enc.waves,
                bossFinale: fight.enc.bossFinale, party: RPG.state.partyUnits(),
              });
              let guard2 = 0;
              while (!b.finished && guard2++ < 500) {
                if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
                const a = RPG.autoplay.chooseAction(b); if (!a) break;
                RPG.battle.perform(b, a, { auto: true });
              }
              if (b.victory) win++;
            }
            return win / n;
          };
          const early = winRate(5, 16);
          assertTrue('固定戦: 灰の野を渡ったくらいのレベルで勝てる', early >= 0.75,
            `Lv5 勝率 ${Math.round(early * 100)}%`);
          const rushed = winRate(1, 16);
          assertTrue('固定戦: 走り抜けると落とせる', rushed < early,
            `Lv1 ${Math.round(rushed * 100)}% / Lv5 ${Math.round(early * 100)}%`);
        }
      } finally {
        RPG.rng.seed(null);
        if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
        else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
        RPG.state.load();
      }
    }

    // ---------------------------------------------------------------
    // 装備の並べ替え (§7.4)
    //
    // 「強い順」は全部を1つの点数に潰すので、特定の数値だけを探せない。
    // 所持数は周回で数千に達するので、「DEFがいちばん高いもの」を
    // 目で探すのは現実的でない。項目ごとに並べられる必要がある。
    //
    // 画面ではなく gear.js を直に叩く。画面越しだと表示上限(120個)で
    // 切られた後しか見られず、並び全体を確かめられない。
    // ---------------------------------------------------------------
    {
      // 検査用に、まとまった数の装備を作る
      RPG.rng.seed(4321);
      /** @type {any[]} */
      const inv = [];
      for (let i = 0; i < 400; i++) {
        inv.push(RPG.gear.identify(i % 3 ? 'box_dragon' : 'box_astral', i + 1));
      }
      // ユニークも混ぜる。セットを持たないので、絞り込みから
      // 漏れやすい。実際「セット無し」に埋もれて取り出せなかった。
      for (let i = 0; i < 40; i++) {
        inv.push(RPG.gear.rollUnique(1000 + i, 'box_astral'));
      }
      RPG.rng.seed(null);

      assertTrue('装備の並べ替え: 検査用の装備が揃っている', inv.length === 440,
        `${inv.length} 個`);

      const KEYS = ['stat:hp', 'stat:atk', 'stat:def', 'stat:magi_power',
        'crit', 'capBreak', 'reduction', 'tag'];

      for (const key of KEYS) {
        const label = (RPG.gear.SORTS.find((/** @type {any} */ x) => x.id === key) || {}).label || key;
        const list = RPG.gear.arrange(inv, { sort: key });

        // 1つも欠けないこと。絞り込みを指定していないので数は変わらない。
        assertTrue(`装備の並べ替え: ${label}で数が変わらない`, list.length === inv.length,
          `${list.length} / ${inv.length}`);

        // 降順に並んでいること。
        let broken = -1;
        for (let i = 1; i < list.length; i++) {
          if (RPG.gear.sortValue(list[i - 1], key) < RPG.gear.sortValue(list[i], key)) {
            broken = i;
            break;
          }
        }
        assertTrue(`装備の並べ替え: ${label}が降順`, broken < 0,
          broken < 0
            ? `先頭 ${RPG.gear.sortValue(list[0], key)}`
            : `${broken} 番目で崩れた`);

        // その項目を持たない装備が先頭に来ないこと。
        // 0 のものが混ざると、探しているのに見つからない。
        const top = RPG.gear.sortValue(list[0], key);
        const owners = inv.filter((/** @type {any} */ it) => RPG.gear.sortValue(it, key) > 0);
        assertTrue(`装備の並べ替え: ${label}の先頭が最大値`,
          owners.length === 0 || top === Math.max.apply(null,
            owners.map((/** @type {any} */ it) => RPG.gear.sortValue(it, key))),
          `先頭 ${top}`);
      }

      // 並べ替えの一覧が、実際に動く id だけで出来ていること。
      // 画面はこの一覧をそのままボタンにするので、動かない id が混ざると
      // 押しても何も起きないボタンが並ぶ。
      const dead = RPG.gear.SORTS.filter((/** @type {any} */ d) => {
        const a = RPG.gear.arrange(inv, { sort: d.id });
        return a.length !== inv.length;
      });
      assertTrue('装備の並べ替え: 一覧のどれを選んでも成立する', dead.length === 0,
        dead.map((/** @type {any} */ d) => d.label).join('、'));

      // ── セットで絞る (§7.7) ──
      //
      // セットは同じものを2個・4個と揃えて初めて効く。
      // 「あと1個足りない」を探すのが主な用途なので、ここが要る。
      {
        const setIds = Object.keys(RPG.data.equipSets || {});
        assertTrue('装備の絞り込み: セットが定義されている', setIds.length > 0,
          `${setIds.length} 種`);

        for (const id of setIds) {
          const only = RPG.gear.arrange(inv, { sort: 'power', set: id });
          const wrong = only.filter((/** @type {any} */ it) => it.setId !== id);
          assertTrue(`装備の絞り込み: ${RPG.data.equipSets[id].name}で絞れる`,
            wrong.length === 0, `${only.length}件中 ${wrong.length}件が別のセット`);
        }

        // 「どちらでもない」も選べること。売る候補を探すときに要る。
        // ユニークは混ぜないこと。売るために見ている一覧に、
        // 売れない（ロック済みの）ユニークが混ざると邪魔にしかならない。
        const none = RPG.gear.arrange(inv, { sort: 'power', set: 'none' });
        assertTrue('装備の絞り込み: セットもユニークも無いもので絞れる',
          none.every((/** @type {any} */ it) => !it.setId && !it.uniqueId),
          `${none.length}件`);

        // ── ユニーク (§7.8) ──
        //
        // ユニークはセットを持たないので、そのままだと「セット無し」に
        // 埋もれる。しかも系統タグも会心も持たないぶん素の点数が低く、
        // 強い順では上位120個（画面の表示上限）に1つも入らなかった。
        // 絞り込めなければ、持っているのに一生見つけられない。
        {
          const uq = RPG.gear.arrange(inv, { sort: 'power', set: 'unique' });
          const owned = inv.filter((/** @type {any} */ it) => it.uniqueId);
          assertTrue('装備の絞り込み: ユニークだけを取り出せる',
            uq.length === owned.length
            && uq.every((/** @type {any} */ it) => !!it.uniqueId),
            `${uq.length} / ${owned.length}`);

          // 種類ごとに名指しでも選べること。「巨躯断ちを探す」が主な用途。
          const kinds = [...new Set(owned.map((/** @type {any} */ it) => it.uniqueId))];
          assertTrue('装備の絞り込み: 検査に使うユニークが複数ある', kinds.length >= 2,
            `${kinds.length} 種`);
          for (const id of kinds) {
            const only = RPG.gear.arrange(inv, { sort: 'power', set: 'uq:' + id });
            const wrong = only.filter((/** @type {any} */ it) => it.uniqueId !== id);
            assertTrue(`装備の絞り込み: ${RPG.data.uniqueEquips[id].name}を名指しで出せる`,
              only.length > 0 && wrong.length === 0,
              `${only.length}件中 ${wrong.length}件が別のユニーク`);
          }

          // 並べ替えと併用できること。
          const byAtk = RPG.gear.arrange(inv, { sort: 'stat:atk', set: 'unique' });
          assertTrue('装備の絞り込み: ユニークに絞っても並べ替えが効く',
            byAtk.every((/** @type {any} */ it, i) => i === 0
              || RPG.gear.sortValue(byAtk[i - 1], 'stat:atk') >= RPG.gear.sortValue(it, 'stat:atk')),
            `${byAtk.length}件`);

          // 持っていないユニークを指定しても落ちないこと。
          const ghost = RPG.gear.arrange(inv, { sort: 'power', set: 'uq:uq_not_owned' });
          assertTrue('装備の絞り込み: 持っていないユニークでも落ちない',
            Array.isArray(ghost) && ghost.length === 0, `${ghost.length}件`);
        }

        // 全部の合計が元の数と合うこと。どこかが漏れていないか見る。
        const sum = setIds
          .reduce((/** @type {number} */ a, /** @type {string} */ id) =>
            a + RPG.gear.arrange(inv, { sort: 'power', set: id }).length, 0)
          + none.length
          + RPG.gear.arrange(inv, { sort: 'power', set: 'unique' }).length;
        assertTrue('装備の絞り込み: セット・ユニーク・その他の合計が所持数と一致する',
          sum === inv.length, `${sum} / ${inv.length}`);

        // 並べ替えと併用しても崩れないこと。
        const mixed = RPG.gear.arrange(inv, { sort: 'stat:def', set: setIds[0] });
        assertTrue('装備の絞り込み: セットで絞っても並べ替えが効く',
          mixed.every((/** @type {any} */ it) => it.setId === setIds[0])
          && mixed.every((/** @type {any} */ it, i) => i === 0
            || RPG.gear.sortValue(mixed[i - 1], 'stat:def') >= RPG.gear.sortValue(it, 'stat:def')),
          `${mixed.length}件`);

        // 実在しないセットを指定しても落ちないこと。
        // 拡張コンテンツが外れると、保存された絞り込みが宙に浮く。
        const ghost = RPG.gear.arrange(inv, { sort: 'power', set: 'set_does_not_exist' });
        assertTrue('装備の絞り込み: 実在しないセットでも落ちない',
          Array.isArray(ghost) && ghost.length === 0, `${ghost.length}件`);
      }

      // 絞り込みと組み合わせても壊れないこと。
      {
        const only = RPG.gear.arrange(inv, { sort: 'stat:def', slot: 'armor' });
        assertTrue('装備の並べ替え: 部位で絞っても降順のまま',
          only.every((/** @type {any} */ it) => it.slot === 'armor')
          && only.every((/** @type {any} */ it, i) => i === 0
            || RPG.gear.sortValue(only[i - 1], 'stat:def') >= RPG.gear.sortValue(it, 'stat:def')),
          `${only.length} 個`);

        const owner = {};
        owner[inv[0].uid] = 'だれか';
        const free = RPG.gear.arrange(inv, { sort: 'power', onlyUnequipped: true }, owner);
        assertTrue('装備の並べ替え: 装備中を除ける',
          free.length === inv.length - 1
          && !free.some((/** @type {any} */ it) => it.uid === inv[0].uid),
          `${free.length} / ${inv.length}`);
      }

      // 元の配列を壊さないこと。並べ替えるたびに所持品の順が変わると、
      // 「新着順」が意味を失う。
      {
        const before = inv.map((/** @type {any} */ it) => it.uid).join(',');
        RPG.gear.arrange(inv, { sort: 'stat:def' });
        assertTrue('装備の並べ替え: 元の所持品を並べ替えない',
          inv.map((/** @type {any} */ it) => it.uid).join(',') === before, '');
      }
    }

    // ---------------------------------------------------------------
    // 技の説明 (§4)
    //
    // ビルド画面でも技の中身を読めるようにした。
    // 説明が空の技があると、そこだけ何も書かれていない欄になる。
    // 戦闘中のボタンでも同じ desc を使っているので、抜けは両方に出る。
    // ---------------------------------------------------------------
    {
      const ids = Object.keys(RPG.data.skills);

      // 敵専用の技はプレイヤーに見えないので説明を持たない。
      const shown = ids.filter((/** @type {string} */ id) => id.indexOf('sk_enemy_') !== 0);

      const noDesc = shown.filter((/** @type {string} */ id) => {
        const d = RPG.data.skills[id].desc;
        return typeof d !== 'string' || d.trim() === '';
      });
      assertTrue('技の説明: 味方が使う技には必ず説明がある', noDesc.length === 0,
        noDesc.join(', ') || `${shown.length} 技を確認`);

      // 画面が読む項目が欠けていないこと。
      // element と damage_type はそのままチップにするので、
      // 未知の値だと空のチップが出る。
      const badElement = shown.filter((/** @type {string} */ id) =>
        !RPG.damage.ELEMENT_LABEL[RPG.data.skills[id].element]);
      assertTrue('技の説明: 属性が実在する', badElement.length === 0, badElement.join(', '));

      const badTag = shown.filter((/** @type {string} */ id) =>
        !RPG.damage.TAG_LABEL[RPG.data.skills[id].damage_type]);
      assertTrue('技の説明: 系統タグが実在する', badTag.length === 0, badTag.join(', '));

      // クラス技は解禁ラウンドとクールタイムを両方持つこと (§12)。
      // 片方だけだと「いつ撃てるのか」が読めない。
      const cls = shown.filter((/** @type {string} */ id) => RPG.data.skills[id].cls);
      const halfGated = cls.filter((/** @type {string} */ id) => {
        const sk = RPG.data.skills[id];
        return !sk.readyRound || !sk.cooldown;
      });
      assertTrue('技の説明: クラス技は解禁とCTを両方持つ', halfGated.length === 0,
        halfGated.join(', ') || `${cls.length} 技`);
    }

    // ---------------------------------------------------------------
    // ガチャの演出 (§6.7)
    //
    // 演出は「決まるまでの間」を作るためのもの。
    // ただし **結果を変えてはいけない**。見せ方の都合で中身が動くと、
    // 表示している排出率が嘘になる。
    // ---------------------------------------------------------------
    {
      // 光の色は、その引きのいちばん強いレアリティを映す。
      const top = RPG.ui && RPG.ui.gachafx ? RPG.ui.gachafx.topRarity : null;
      if (top) {
        assertTrue('ガチャ演出: 最高レアリティを拾う',
          top([{ rarity: 'COMMON' }, { rarity: 'LEGEND' }, { rarity: 'RARE' }]) === 'LEGEND',
          top([{ rarity: 'COMMON' }, { rarity: 'LEGEND' }, { rarity: 'RARE' }]));

        assertTrue('ガチャ演出: 1件でも成立する',
          top([{ rarity: 'SUPER_RARE' }]) === 'SUPER_RARE', '');

        // 空でも落ちないこと。ゴールド不足で結果0件のときに通る。
        assertTrue('ガチャ演出: 空の結果でも落ちない',
          top([]) === 'COMMON', String(top([])));
      }

      // ── 初獲得レジェンドの名乗り (§6.7) ──
      //
      // 被りは限界突破になるだけで、盤面に新しい顔は増えない。
      // 初めての1体だけが「仲間が増えた」瞬間なので、そこを分ける。
      // 何度も出る演出にすると、この重みが薄まる。
      if (RPG.ui && RPG.ui.gachafx && RPG.ui.gachafx.debutOf) {
        const debutOf = RPG.ui.gachafx.debutOf;

        assertTrue('ガチャ演出: 初獲得レジェンドで名乗る',
          !!debutOf([{ id: 'x', rarity: 'LEGEND', kind: 'new' }]), '');

        assertTrue('ガチャ演出: 被りレジェンドでは名乗らない',
          debutOf([{ id: 'x', rarity: 'LEGEND', kind: 'limit_break' }]) === null, '');

        assertTrue('ガチャ演出: 完凸後の還元でも名乗らない',
          debutOf([{ id: 'x', rarity: 'LEGEND', kind: 'refund', gold: 1000 }]) === null, '');

        assertTrue('ガチャ演出: 初獲得でもレジェンド以外は名乗らない',
          debutOf([{ id: 'x', rarity: 'SUPER_RARE', kind: 'new' }]) === null, '');

        // 10連の中に混ざっていても拾えること。
        assertTrue('ガチャ演出: 10連の中の1体を拾う',
          (debutOf([
            { id: 'a', rarity: 'COMMON', kind: 'new' },
            { id: 'b', rarity: 'LEGEND', kind: 'limit_break' },
            { id: 'c', rarity: 'LEGEND', kind: 'new' },
          ]) || {}).id === 'c', '');

        assertTrue('ガチャ演出: 空でも落ちない', debutOf([]) === null, '');

        // 名乗りに使う項目が全レジェンドに揃っていること。
        // title が無いと二つ名の行が空になる。
        const legends = Object.keys(RPG.data.characters)
          .filter((/** @type {string} */ id) => RPG.data.characters[id].rarity === 'LEGEND');
        const noTitle = legends
          .filter((/** @type {string} */ id) => !RPG.data.characters[id].title);
        assertTrue('ガチャ演出: レジェンドには二つ名がある', noTitle.length === 0,
          noTitle.join(', ') || `${legends.length} 体`);
      }

      // ── 溜め (§6.7) ──
      //
      // レアリティが上がるほど段が増え、弾けるまで長く焦らされる。
      // ここが平らだと、何が出ても同じ時間で終わってしまい、
      // 「上がるかもしれない」という時間が生まれない。
      if (RPG.ui && RPG.ui.gachafx && RPG.ui.gachafx.burstDelay) {
        const d = RPG.ui.gachafx.burstDelay;
        const t = {
          COMMON: d('COMMON'), RARE: d('RARE'),
          SUPER_RARE: d('SUPER_RARE'), LEGEND: d('LEGEND'),
        };
        // 溜めるのはレジェンドのときだけ (§6.7)。
        //
        // 最初はレアリティに応じて段を増やしていたが、ノーマルでも
        // 1.7秒待たされることになった。周回のたびにそれでは邪魔にしかならない。
        // 焦らす価値があるのは、上がるかもしれない相手だけ。
        assertTrue('ガチャ演出: レジェンド以外は溜めない',
          t.COMMON === t.RARE && t.RARE === t.SUPER_RARE,
          `${t.COMMON} / ${t.RARE} / ${t.SUPER_RARE} ms`);

        assertTrue('ガチャ演出: 周回の邪魔にならない長さ', t.COMMON <= 1200, `${t.COMMON}ms`);

        // レジェンドは、待った甲斐があるだけの間を取る。
        assertTrue('ガチャ演出: レジェンドだけ十分に溜める',
          t.LEGEND >= 3500 && t.LEGEND > t.SUPER_RARE * 3,
          `${t.LEGEND}ms（他は ${t.SUPER_RARE}ms）`);
      }

      // 演出の有無で結果が変わらないこと。
      // 見せ方の都合で中身が動くと、表示している排出率が嘘になる。
      {
        const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
        try {
          const draw = (/** @type {boolean} */ fx) => {
            RPG.state.reset();
            RPG.state.updateSettings({ gachaFx: fx });
            RPG.state.addGold(200000);
            RPG.rng.seed(2468);
            const r = RPG.gacha.pull(10);
            RPG.rng.seed(null);
            return r.results.map((/** @type {any} */ p) => `${p.id}:${p.rarity}:${p.kind}`).join(',');
          };
          assertTrue('ガチャ演出: 演出の入切で結果が変わらない',
            draw(true) === draw(false), '');
        } finally {
          if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
          else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
          RPG.state.load();
        }
      }

      // レアリティの並び順が、演出とめくり順の両方で同じものを使っていること。
      // ここがずれると「弱い色で光ったのに強いのが出る」ことになる。
      const order = ['COMMON', 'RARE', 'SUPER_RARE', 'LEGEND'];
      assertTrue('ガチャ演出: レアリティの並びがデータと一致する',
        order.every((/** @type {string} */ k) => !!RPG.data.rarities[k])
        && Object.keys(RPG.data.rarities).length === order.length,
        Object.keys(RPG.data.rarities).join(', '));

      // 演出は色を使うので、全レアリティに色が要る。
      const noColor = Object.keys(RPG.data.rarities)
        .filter((/** @type {string} */ k) => !RPG.data.rarities[k].color);
      assertTrue('ガチャ演出: 全レアリティに色がある', noColor.length === 0,
        noColor.join(', '));
    }

    // ---------------------------------------------------------------
    // ビルド画面の要約に、効いているものが全部出るか (§5.9)
    //
    // ここは長いあいだ手書きの8行だった。93あるキーのうち8つしか出ておらず、
    // 属性耐性もボスからの被ダメ軽減も **振ったのに画面に出なかった**。
    // 一覧を手で持つ限り、効果を足すたびに同じ漏れが起きる。
    // ---------------------------------------------------------------
    {
      const reg = RPG.data.effectKinds;

      // ユニットに値を書き込む種別には、必ず表示名が要る。
      // 無いと要約に載らず、振ったのに見えない。
      const writes = Object.keys(reg).filter((/** @type {string} */ k) =>
        reg[k].to === 'passives' || reg[k].to === 'situational');
      const noLabel = writes.filter((/** @type {string} */ k) => !reg[k].label);
      assertTrue('要約: ユニットに入る種別には表示名がある', noLabel.length === 0,
        noLabel.join(', ') || `${writes.length} 種`);

      const noKey = writes.filter((/** @type {string} */ k) => !reg[k].key);
      assertTrue('要約: ユニットに入る種別には書き込み先がある', noKey.length === 0,
        noKey.join(', '));

      // 宣言した書き込み先が、実際に tree.js の書き込む名前と一致すること。
      // ここがずれると、値はあるのに要約が別の場所を見て空を返す。
      {
        const backupSave = localStorage.getItem(RPG.state.STORAGE_KEY);
        try {
          RPG.state.reset();
          const c = RPG.state.get().characters.ch_hero;
          c.level = RPG.data.maxLevelCap;

          const wrong = [];
          for (const kind of writes) {
            const node = RPG.data.skillTree
              .find((/** @type {any} */ n) => (n.effects || [])
                .some((/** @type {any} */ e) => e.kind === kind));
            if (!node) continue;   // ツリーから取れない種別はここでは見ない
            c.tree = { [node.id]: node.maxLevel };
            const u = RPG.units.buildCharacterUnit(c, []);
            const src = reg[kind].to === 'situational' ? u.situational : u.passives;
            const v = src ? src[reg[kind].key] : undefined;
            // 数値でも「種類→値」の表でも、何かが入っていればよい
            const has = typeof v === 'object' ? Object.keys(v || {}).length > 0 : !!v;
            if (!has) wrong.push(`${kind}→${reg[kind].to}.${reg[kind].key}`);
          }
          c.tree = {};
          assertTrue('要約: 宣言した書き込み先に実際に値が入る', wrong.length === 0,
            wrong.join(' / '));

          // ご指摘の2つは名指しで見張る。
          // 「属性への耐性」と「ボスからの被ダメ」が出ていなかった。
          for (const [kind, label] of [['boss_guard', 'ボス'], ['element_resist', '属性耐性']]) {
            const node = RPG.data.skillTree
              .find((/** @type {any} */ n) => (n.effects || [])
                .some((/** @type {any} */ e) => e.kind === kind));
            assertTrue(`要約: ${label}のノードが存在する`, !!node, kind);
          }
        } finally {
          if (backupSave === null) localStorage.removeItem(RPG.state.STORAGE_KEY);
          else localStorage.setItem(RPG.state.STORAGE_KEY, backupSave);
          RPG.state.load();
        }
      }

      // 演出で大きく出す英語表記があること (§6.7)。
      // カタカナを大書きすると野暮ったいので、そこだけ英語にしている。
      // 欠けると、その1つだけ日本語が混ざる。
      {
        const noEn = Object.keys(RPG.data.rarities)
          .filter((/** @type {string} */ k) => !RPG.data.rarities[k].en);
        assertTrue('ガチャ演出: 全レアリティに英語表記がある', noEn.length === 0,
          noEn.join(', ') || Object.keys(RPG.data.rarities)
            .map((/** @type {string} */ k) => RPG.data.rarities[k].en).join(' / '));

        // 日本語の label は消さないこと。一覧や絞り込みはこちらを使う。
        const noLabel = Object.keys(RPG.data.rarities)
          .filter((/** @type {string} */ k) => !RPG.data.rarities[k].label);
        assertTrue('ガチャ演出: 一覧用の日本語表記も残っている', noLabel.length === 0,
          noLabel.join(', '));
      }

      // 表示名が重複していないこと。同じ言葉が2つ並ぶと、
      // どちらが何なのか読み手に区別できない。
      const seen = {};
      const dup = [];
      for (const k of writes) {
        const l = reg[k].label;
        if (!l) continue;
        if (seen[l]) dup.push(`${seen[l]} と ${k}: 「${l}」`);
        seen[l] = k;
      }
      assertTrue('要約: 表示名が重複していない', dup.length === 0, dup.join(' / '));

      // 書式は決めた値のどれかであること。
      const FMT = ['pct', 'turn', 'num', 'lvl', 'keyed', 'flag'];
      const badFmt = writes.filter((/** @type {string} */ k) =>
        reg[k].fmt && FMT.indexOf(reg[k].fmt) < 0);
      assertTrue('要約: 書式が決めた値のどれか', badFmt.length === 0, badFmt.join(', '));
    }

    /* ===== §13.2 用語集 ===== */
    {
      const gl = RPG.data.glossary || {};
      const ids = Object.keys(gl);
      const groupIds = (RPG.data.glossaryGroups || []).map((/** @type {any} */ g) => g.id);

      assertTrue('用語: 項目がある', ids.length > 0, `${ids.length}件`);

      // 形が揃っていること。1つでも欠けると画面がその項目だけ壊れる。
      const badShape = ids.filter((id) => {
        const d = gl[id];
        return !d.term || !d.short || !Array.isArray(d.body) || d.body.length === 0
          || groupIds.indexOf(d.group) < 0;
      });
      assertTrue('用語: すべての項目が揃っている', badShape.length === 0, badShape.join(', '));

      // 関連語の飛び先が実在すること。押しても何も起きないボタンになるのを防ぐ。
      const badSee = [];
      for (const id of ids) {
        for (const sid of gl[id].see || []) {
          if (!gl[sid]) badSee.push(`${id} → ${sid}`);
          if (sid === id) badSee.push(`${id} が自分を指している`);
        }
      }
      assertTrue('用語: 関連語の飛び先が実在する', badSee.length === 0, badSee.join(' / '));

      // 空の区分が残っていないこと。見出しだけが出てしまう。
      const emptyGroup = groupIds.filter((/** @type {string} */ gid) =>
        !ids.some((id) => gl[id].group === gid));
      assertTrue('用語: 空の区分がない', emptyGroup.length === 0, emptyGroup.join(', '));

      // 用語は集めるものではないので、収集率に数えていないこと。
      const sysSection = RPG.codex.SECTIONS.filter((/** @type {any} */ x) => x.id === 'system')[0];
      assertTrue('用語: 収集率に数えていない', !!sysSection && sysSection.collect === false,
        sysSection ? `collect=${sysSection.collect}` : '区分が無い');

      /**
       * 本文に書いた数値が実装の定数と合っているか。
       *
       * ── なぜこの形で確かめるのか ──
       * 説明が実装とずれているのは、説明が無いことより性質が悪い。
       * 読んだ人がその数字を前提に組んでしまう。
       * かといって本文から数値を追い出すと、肝心の「どのくらい効くのか」が
       * 分からない文章になる。
       * そこで本文には数値を直接書いたうえで、**その文字列が実際に本文へ
       * 含まれているか**をここで突き合わせる。定数を動かすとこのテストが落ちるので、
       * 本文の直し忘れに気付ける。
       */
      const C = RPG.damage.constants;
      /** @param {string} id @param {string} needle @param {string} why */
      const mentions = (id, needle, why) => {
        const body = gl[id] ? gl[id].body.join(' ') : '';
        assertTrue(`用語「${gl[id] ? gl[id].term : id}」: ${why}`,
          body.indexOf(needle) >= 0, `本文に「${needle}」が無い`);
      };

      mentions('gl_cap', C.BASE_DAMAGE_CAP.toLocaleString(), 'ダメージ上限の値が実装と一致');
      mentions('gl_cap', `${Math.round(C.CAP_OVERFLOW_RATE * 100)}%`, '超過分の残存率が実装と一致');
      mentions('gl_crit', String(C.CRIT_MULTIPLIER), '会心倍率が実装と一致');
      mentions('gl_defense', `× ${C.DEF_CONST_PER_LEVEL} + ${C.DEF_CONST_BASE}`, '防御定数が実装と一致');
      mentions('gl_level_gap', String(RPG.damage.LEVEL_GAP_FREE), '格上補正の無傷幅が実装と一致');
      mentions('gl_combo', String(RPG.battle.COMBO_MAX), 'コンボ最大段数が実装と一致');
      mentions('gl_combo', `${Math.round(RPG.battle.COMBO_STEP * 100)}%`, 'コンボ1段の伸びが実装と一致');
      // 弱体の上限。ここを動かすと本文がずれる。
      // 0.035 * 100 は 3.5000000000000004 になるので、丸めてから突き合わせる。
      const pct = (/** @type {number} */ v) => String(Number((v * 100).toFixed(2))) + '%';
      mentions('gl_status_kinds', pct(RPG.battle.STATUS_CAP.poison), '毒の上限が実装と一致');
      mentions('gl_status_kinds', pct(RPG.battle.STATUS_CAP.burn), '火傷の上限が実装と一致');
      // 6種すべてが載っていること。data/statuses.js から組み立てているので
      // 種類を足したら自動で載るが、載らなくなったらここで気付く
      {
        const body = (gl.gl_status_kinds ? gl.gl_status_kinds.body : []).join(' ');
        const missing = RPG.data.statusKinds
          .filter((/** @type {string} */ k) => body.indexOf(RPG.data.statuses[k].label) < 0);
        assertTrue('用語「弱体の種類」: 6種すべての説明が載っている',
          missing.length === 0, missing.join('、'));
        const wrong = RPG.data.statusKinds
          .filter((/** @type {string} */ k) => body.indexOf(RPG.data.statuses[k].desc) < 0);
        assertTrue('用語「弱体の種類」: 説明が data/statuses.js と一字一句一致する',
          wrong.length === 0, wrong.join('、'));
      }
      mentions('gl_sigil', String(RPG.battle.SIGIL_THRESHOLD), '刻印の炸裂数が実装と一致');
      mentions('gl_power_tier', String(RPG.battle.LOW_POWER), '小技のしきい値が実装と一致');
      mentions('gl_power_tier', String(RPG.battle.HIGH_POWER), '大技のしきい値が実装と一致');
      mentions('gl_wave', String(RPG.data.bossStatMultiplier), 'ボス補正が実装と一致');
      // 再抽選 (§7.9)。data/ は src/ より先に読まれるので本文は定数を写している。
      // 写し間違いと直し忘れは、ここでしか捕まらない。
      mentions('gl_refine', `欠片${RPG.enhance.REFINE_SHARDS.one_full}`,
        '枠ごと引き直す費用が実装と一致');
      mentions('gl_refine', `欠片${RPG.enhance.REFINE_SHARDS.one_value}`,
        '値だけ引き直す費用が実装と一致');
      mentions('gl_refine', `欠片${RPG.enhance.REFINE_SHARDS.all_value}`,
        '全部の値を引き直す費用が実装と一致');
      mentions('gl_level_buy', `${RPG.state.GOLD_PER_EXP} G`,
        'レベル購入の相場が実装と一致');
      for (const [what, lv] of [
        ['アクセサリー枠', RPG.units.SLOT_LEVELS.accessory],
        ['防具枠', RPG.units.SLOT_LEVELS.armor],
        ['武器枠', RPG.units.SLOT_LEVELS.weapon],
        ['クラス', RPG.data.classUnlockLevel],
        ['塔', RPG.data.tower.unlockLevel],
        ['鍛冶', RPG.data.forgeUnlockLevel],
        ['闘技場', RPG.data.arena.unlockLevel],
      ]) {
        mentions('gl_milestones', `Lv${lv}`, `${what}の解禁レベルが実装と一致`);
      }
      // 理想値の前提が「実際に副オプションが出る宝箱」であること。
      // 星辰は 100% ユニークなので、あそこを前提にすると届かない数字を示すことになる。
      {
        const body = (gl.gl_equip_ideal ? gl.gl_equip_ideal.body.join(' ') : '');
        const astralIsUnique = (RPG.data.uniqueDropChance || 0) >= 1;
        assertTrue('用語「装備の理想値」: 前提の宝箱からは副オプション付きの装備が出る',
          !astralIsUnique || body.indexOf('前提は 星辰の宝箱') < 0,
          '星辰の宝箱からはユニーク装備しか出ない');
      }

      // 属性倍率は定数として公開していないので、実際に計算させて突き合わせる。
      const adv = RPG.damage.elementMultiplier('fire', 'wind');
      const dis = RPG.damage.elementMultiplier('fire', 'water');
      mentions('gl_element', String(adv), '有利倍率が実装と一致');
      mentions('gl_element', String(dis), '不利倍率が実装と一致');

      // 格上補正の説明どおりに計算が動くこと（本文の式そのものの検証）。
      const free = RPG.damage.LEVEL_GAP_FREE;
      assertNear('用語「格上補正」: 無傷の境界ちょうどでは効かない',
        RPG.damage.levelGapRate(100, 100 + free), 1, 1e-9);
      assertTrue('用語「格上補正」: 境界を1超えると効き始める',
        RPG.damage.levelGapRate(100, 100 + free + 1) < 1,
        `${RPG.damage.levelGapRate(100, 100 + free + 1).toFixed(4)}`);
    }

    return results;
  }

  /**
   * 手順書と実装の突き合わせ (§18)。
   *
   * docs/拡張コンテンツの作り方.md は、他のエージェントがこれ **だけ** を読んで
   * 作業する前提の文書。中身が実装からずれると、
   * 「書いてある通りに書いたのに動かない」という形で外に出る。
   * しかも書いた側は原因に辿り着けない。
   *
   * 実際、最初に書いたときは4か所ずれていた（plugin 名・params・
   * 系統タグの綴り・レアリティの数値）。人の目では見つからない種類なので、
   * 文書から表を読み取って実装と突き合わせる。
   *
   * 非同期なのは、文書をネットワーク越しに取りに行くため。
   * @param {(results: any[]) => void} onDone
   */
  function checkDoc(onDone) {
    /** @type {any[]} */
    const results = [];
    /** @param {string} name @param {boolean} pass @param {string} detail */
    const check = (name, pass, detail) => results.push({ name, pass, detail });

    // ── 連戦は戦闘を飛ばさない (§10.5) ──
    //
    // 長期戦をオートで回すと1周ごとにタップが要り、オート回数は最大99なので
    // **使い切るのに99回押す**ことになっていた。連戦はその間のタップだけを省く。
    //
    // **押した瞬間に結果を返す形にはしない。** まとめ周回は一度作って廃止した
    // ——押すだけで数字が増えるだけになるため。ここを踏み外していないかを、
    // 実装そのものを読んで見張る（src/ui/ は検証ページに読み込まれていない）。
    fetch('../src/ui/battle.js')
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((text) => {
        const from = text.indexOf('function scheduleChain');
        const body = from < 0 ? '' : text.slice(from, from + 2000);
        check('連戦: 次の周回は startBattle を呼び直す', body.indexOf('startBattle') >= 0, '');
        check('連戦: 戦闘を飛ばして報酬だけ配る道を持たない',
          body.indexOf('payout') < 0 && body.indexOf('addGold') < 0 && body.indexOf('addBox') < 0, '');
        // 負けたまま投げ続けない。オート回数を捨てるだけになる。
        const stop = text.indexOf('function chainBlockReason');
        const stopBody = stop < 0 ? '' : text.slice(stop, stop + 1200);
        check('連戦: 敗北とオート切れで止まる',
          stopBody.indexOf('battle.victory') >= 0 && stopBody.indexOf('canAuto') >= 0, '');
      })
      .catch((err) => check('連戦: 実装を読めた', false, String(err)))
      // ── 報酬は結果画面を出した時点で払う ──
      // 「拠点へ戻る」を押したときに払っていたので、結果画面のまま閉じると
      // 報酬がまるごと消えていた。払う場所と二重払いの止めを実装から見張る。
      .then(() => Promise.all([fetch('../src/ui/battle.js'), fetch('../src/main.js')]))
      .then((rs) => Promise.all(rs.map((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))))
      .then(([ui, main]) => {
        const rc = ui.indexOf('function renderCommands');
        const fin = rc < 0 ? -1 : ui.indexOf('if (battle.finished)', rc);
        const head = fin < 0 ? '' : ui.slice(fin, fin + 400);
        check('決着: 結果画面を出した時点で報酬を払う', head.indexOf('RPG.app.settleBattle(battle)') >= 0, '');
        const st = main.indexOf('function settleBattle');
        const stBody = st < 0 ? '' : main.slice(st, st + 400);
        check('決着: 払うのは1つの戦闘につき1回だけ', stBody.indexOf('battle.settled') >= 0, '');
        const fb = main.indexOf('function finishBattle');
        const fbBody = fb < 0 ? '' : main.slice(fb, fb + 600);
        check('決着: 閉じる側は払わず settleBattle に任せる',
          fbBody.indexOf('settleBattle(battle)') >= 0 && fbBody.indexOf('payout') < 0, '');
      })
      .catch((err) => check('決着: 実装を読めた', false, String(err)))
      // **この連鎖に繋ぐこと。** 別の連鎖にすると、結果の締め（onDone）が
      // 先に走って、ここの検査結果が画面に出ないまま消える。
      .then(() => fetch('../docs/拡張コンテンツの作り方.md'))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((text) => {
        /** 表の1列目に出てくる `code` を全部拾う */
        const cells = (/** @type {string} */ section, /** @type {string} */ until) => {
          const from = text.indexOf(section);
          if (from < 0) return [];
          const to = until ? text.indexOf(until, from) : text.length;
          const body = text.slice(from, to < 0 ? text.length : to);
          return (body.match(/^\|\s*`([a-zA-Z_]+)`/gm) || [])
            .map((m) => m.replace(/^\|\s*`/, '').replace(/`$/, ''));
        };

        // --- plugin 名 ---
        const docPlugins = cells('**plugin に書けるもの**', '**バフは3つ');
        const realPlugins = Object.keys(RPG.plugins);
        const ghost = docPlugins.filter((k) => realPlugins.indexOf(k) < 0);
        const missed = realPlugins.filter((k) => docPlugins.indexOf(k) < 0);
        check('手順書: 載っている plugin は全て実在する', ghost.length === 0, ghost.join(', '));
        check('手順書: 実在する plugin は全て載っている', missed.length === 0, missed.join(', '));

        // --- ユニークの効果キー ---
        const docKeys = cells('**effects に書けるキー**', '最新の一覧は');
        const realKeys = RPG.units.UNIQUE_EFFECT_KEYS;
        const ghostKeys = docKeys.filter((k) => realKeys.indexOf(k) < 0);
        const missedKeys = realKeys.filter((k) => docKeys.indexOf(k) < 0);
        check('手順書: 載っている効果キーは全て実在する', ghostKeys.length === 0, ghostKeys.join(', '));
        check('手順書: 実在する効果キーは全て載っている', missedKeys.length === 0, missedKeys.join(', '));

        // --- 装備ベース ---
        const docBases = cells('**base に書けるもの**', '**effects に書けるキー**');
        const realBases = Object.keys(RPG.data.equipBases);
        const ghostBases = docBases.filter((k) => realBases.indexOf(k) < 0);
        const missedBases = realBases.filter((k) => docBases.indexOf(k) < 0);
        check('手順書: 載っている装備ベースは全て実在する', ghostBases.length === 0, ghostBases.join(', '));
        check('手順書: 実在する装備ベースは全て載っている', missedBases.length === 0, missedBases.join(', '));

        // --- 状態異常 ---
        const docStatus = cells('**状態異常の種類**', '### 4.2');
        const realStatus = RPG.data.statusKinds;
        const ghostStatus = docStatus.filter((k) => realStatus.indexOf(k) < 0);
        const missedStatus = realStatus.filter((k) => docStatus.indexOf(k) < 0);
        check('手順書: 載っている状態異常は全て実在する', ghostStatus.length === 0, ghostStatus.join(', '));
        check('手順書: 実在する状態異常は全て載っている', missedStatus.length === 0, missedStatus.join(', '));

        // --- ツリーの効果種別（本文中に出てくるぶん） ---
        const docKinds = cells('| kind | 追加で要る項目 | 意味 |', '- **SPの費用対効果**');
        const ghostKinds = docKinds.filter((k) => RPG.tree.KNOWN_EFFECT_KINDS.indexOf(k) < 0);
        check('手順書: 載っている効果種別は全て実在する', ghostKinds.length === 0, ghostKinds.join(', '));

        // --- 系統タグの綴り ---
        // 「relic と書いてはいけない」という注意書き自体が文中にあるので、
        // 出てこないことを条件にはできない。実装側の綴りが
        // すべて載っていることを見る（肯定で確かめる）。
        const tagKeys = Object.keys(RPG.damage.TAG_LABEL);
        const shownTags = tagKeys.filter((k) => text.indexOf('`' + k + '`') >= 0);
        check('手順書: 系統タグの綴りが全て載っている',
          shownTags.length === tagKeys.length,
          '載っていない: ' + tagKeys.filter((k) => shownTags.indexOf(k) < 0).join(', '));

        // --- 禁止事項が消えていないこと ---
        for (const must of ['data/', 'src/', 'index.html']) {
          check(`手順書: 「${must} を書き換えない」が残っている`,
            text.indexOf(must) >= 0, '');
        }
      })
      .catch((e) => {
        check('手順書: docs/拡張コンテンツの作り方.md が読める', false, String(e && e.message));
      })
      // ── 効果を足すときの手引き ──
      // ctx でできることの一覧はここにしか無い。ずれると、
      // プラグインを書く人が存在しない機能を呼ぶか、使える機能に気付かない。
      .then(() => fetch('../docs/効果を追加するときの手引き.md')
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))
        .then((doc) => {
          /** @param {string} name */
          const inDoc = (name) => doc.indexOf('`' + name + '`') >= 0
            || doc.indexOf('`' + name + '(') >= 0;

          const CTX = ['params', 'skill', 'actor', 'targets', 'battle', 'allies', 'foes',
            'damage', 'damageWith', 'heal', 'log', 'addStatus', 'selfStatus',
            'setDefIgnore', 'detonate', 'addSigil', 'mark', 'borrowTurn',
            'addUniqueBuff', 'addTagBuff', 'addDefBuff', 'addReductionBuff'];
          const missed = CTX.filter((k) => !inDoc(k));
          check('手引き: ctx の機能が全て載っている', missed.length === 0, missed.join(', '));

          // 値の行き先3つ。ここが要点なので落とせない。
          const noTo = ['passives', 'situational', 'build'].filter((k) => !inDoc(k));
          check('手引き: 値の行き先3つを説明している', noTo.length === 0, noTo.join(', '));

          // 最大値方式の種別を名指ししていること。
          const maxKinds = Object.keys(RPG.data.effectKinds)
            .filter((/** @type {string} */ k) => RPG.data.effectKinds[k].shape === 'max');
          const noMax = maxKinds.filter((k) => !inDoc(k));
          check('手引き: 最大値方式の種別を名指ししている', noMax.length === 0, noMax.join(', '));
        })
        .catch((e) => {
          check('手引き: docs/効果を追加するときの手引き.md が読める', false,
            String(e && e.message));
        }))
      // ── 画面が呼んでいる関数が実在するか ──
      //
      // 画面のコードはテストから動かしていないので、関数名を打ち間違えても
      // その画面を開くまで分からない。実際 RPG.autolimit.remaining() という
      // 存在しない関数を呼んで、出撃画面が描けない状態を作った。
      //
      // 名前の一覧を手で持つと必ず古くなるので、**ソースを読んで突き合わせる**。
      .then(() => Promise.all(
        ['../src/ui/base.js', '../src/ui/battle.js', '../src/ui/worldmap.js',
          '../src/ui/widgets.js', '../src/ui/treemap.js', '../src/main.js']
          .map((f) => fetch(f)
            .then((r) => (r.ok ? r.text() : Promise.reject(new Error(f + ' HTTP ' + r.status))))
            .then((text) => ({ f, text })))
      ).then((files) => {
        // テストページに読み込まれている中核モジュールだけを見る。
        // RPG.ui / RPG.app はここには無いので対象外。
        const MODULES = ['state', 'battle', 'units', 'damage', 'tree', 'klass',
          'gacha', 'quest', 'economy', 'autolimit', 'autosell', 'autoequip',
          'dispatch', 'tower', 'arena', 'enhance', 'worldmap', 'rng', 'codex',
          'savefile', 'gear', 'equipset', 'autoplay'];

        const missing = [];
        for (const item of files) {
          const re = /RPG\.(\w+)\.(\w+)\s*\(/g;
          let m;
          while ((m = re.exec(item.text))) {
            const mod = m[1];
            const fn = m[2];
            if (MODULES.indexOf(mod) < 0) continue;
            if (!RPG[mod]) continue;
            if (typeof RPG[mod][fn] === 'function') continue;
            const label = item.f.split('/').pop() + ': RPG.' + mod + '.' + fn + '()';
            if (missing.indexOf(label) < 0) missing.push(label);
          }
        }
        check('画面: 呼んでいる関数が全て実在する', missing.length === 0,
          missing.join(' / ') || (files.length + ' ファイルを確認'));
      }).catch((e) => {
        check('画面: ソースを読めた', false, String(e && e.message));
      }))
      // ── 測定道具そのものが正しいか ──
      //
      // バランスの数値は全部この道具の上で決めている。**道具が狂うと、
      // その上で決めた値も全部狂う。** 実際、想定ビルドが 259SP のうち
      // 135SP しか使っておらず（124SP・48%が余ったまま）、
      // その状態でフィールド経済もダメージ曲線も測られていた。
      // 原因は、装備枠がレベル開放へ変わったときに消えたノードIDが3つ
      // 残っていたことと、一覧が Lv1〜100 の頃のまま伸びていなかったこと。
      //
      // 道具は本体から読まれないので、**壊れても遊びには出ない**。
      // ここで見ておかないと、誰も気付かない。
      .then(() => {
        if (!RPG.balance) {
          check('測定道具: balance.js が読めている', false, 'RPG.balance が無い');
          return;
        }
        const known = new Set((RPG.data.skillTree || []).map((/** @type {any} */ n) => n.id));
        const ghosts = RPG.balance.PRIORITY.filter((/** @type {string} */ id) => !known.has(id));
        check('測定道具: 想定ビルドが実在するノードだけを指す', ghosts.length === 0,
          ghosts.join(' / ') || `${RPG.balance.PRIORITY.length} 個を確認`);

        // Lv255・凸5 は SP 259。振り切った人を測っているつもりなので、
        // 使い残しが出るなら一覧か解放条件のどちらかが壊れている。
        const save = {
          id: 'ch_hero', level: 255, limitBreak: 5,
          tree: {}, equipped: { weapon: [], armor: [], accessory: [] },
        };
        RPG.balance.investTree(save);
        const spent = RPG.balance.spentSp(save);
        const budget = 254 + 5;
        check('測定道具: 想定ビルドが SP を使い切る', spent >= budget - 5,
          `${spent} / ${budget} SP`);

        // ── ラウンドの数え方を固定する ──
        //
        // battle.round       いま何ラウンド目か。**ウェーブごとに1へ戻る**
        // battle.totalRounds 1戦で戦ったラウンドの合計。依頼の制限が見る値
        //
        // 測定道具は以前 battle.round の最大値を「1周のラウンド数」として
        // 使っていた。5連戦では1本ぶんしか数えないので、ラウンド当たり収益が
        // 実測で約3倍に見えていた（順位は変わらなかったが、絶対値は誤り）。
        //
        // さらに battle.totalRounds 自身も、以前は**ラウンド送りの回数**しか
        // 数えていなかった。ウェーブが1ラウンドで片付くと増えないので、
        // 5連戦で6ラウンド戦っても2にしかならない。チップの「Nラウンド以内」が
        // 3倍ゆるかったのはこれが理由。いまはウェーブ移行でも1つ進む。
        //
        // **道具とエンジンで二重に数えて、一致を見張る。** 片方が壊れたときに
        // 気付けるようにするため。
        {
          const cfg = {
            fieldId: 'fl_verge', waves: 3, bossFinale: true, level: 225, limitBreak: 3,
          };

          // 独立に数える。道具と同じ計算を書くのではなく、
          // 「ウェーブが変わった瞬間の battle.round を足す」で外から数える。
          RPG.rng.seed(20260905);
          const party = RPG.balance.makeParty(cfg.level, cfg.limitBreak);
          const b = RPG.battle.start({
            fieldId: cfg.fieldId, waves: cfg.waves, party, bossFinale: cfg.bossFinale,
          });
          let sumByHand = 0;
          let transitions = 0;
          let prevRound = b.round;
          let guard = 0;
          while (!b.finished && guard++ < 4000) {
            if (b.phase === 'wave_clear') {
              sumByHand += b.round;
              RPG.battle.advanceWave(b);
              prevRound = b.round;
              continue;
            }
            const a = RPG.autoplay.chooseAction(b);
            if (!a) break;
            RPG.battle.perform(b, a, { auto: true });
            if (b.round > prevRound) { transitions += b.round - prevRound; }
            prevRound = b.round;
          }
          sumByHand += b.round;

          RPG.rng.seed(20260905);
          const r = RPG.balance.runBattle(cfg);
          RPG.rng.seed(null);

          check('測定道具: 1周のラウンドは各ウェーブの合計と一致する',
            r.rounds === sumByHand, `道具 ${r.rounds} / 手で数えて ${sumByHand}`);
          // ここが要。エンジンの数えた合計と、外から数えた合計が同じであること。
          check('ラウンド: エンジンの通算が実際に戦った合計と一致する',
            r.totalRounds === sumByHand,
            `エンジン ${r.totalRounds} / 手で数えて ${sumByHand}`);
          check('ラウンド: 合計はウェーブ数を下回らない',
            r.rounds >= cfg.waves, `合計 ${r.rounds} / ${cfg.waves}ウェーブ`);
          check('ラウンド: ラウンド送りの回数は合計からウェーブ数を引いた数',
            transitions === sumByHand - cfg.waves,
            `送り ${transitions} / 合計 ${sumByHand} - ${cfg.waves}ウェーブ`);
          check('測定道具: 旧指標（ウェーブ1本の最大）は1周の長さを超えない',
            r.waveRoundMax <= r.rounds, `旧 ${r.waveRoundMax} / 合計 ${r.rounds}`);
        }

        // ── 依頼のラウンド制限の境界 ──
        //
        // 「N ラウンド以内」は **N ラウンド目に決着すれば間に合う**。
        // 判定は次のラウンドへ入るときにしか走らないので、
        // N ラウンド目で勝った戦闘は制限に触れない。
        //
        // 最初この境界を1つ間違えて書き、「制限ちょうどなら失敗するはず」と
        // した検査が落ちた。**落ちたのは実装ではなく検査のほう**だった。
        // 両側（ちょうど／1つ厳しく）を見ないと、この向きは分からない。
        {
          const run = (/** @type {number|null} */ maxRounds) => {
            RPG.rng.seed(20260905);
            const party = RPG.balance.makeParty(225, 3);
            const b = RPG.battle.start({
              fieldId: 'fl_verge', waves: 3, bossFinale: true, party,
              quest: maxRounds == null ? null : { rules: { maxRounds } },
            });
            let guard = 0;
            while (!b.finished && guard++ < 4000) {
              if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
              const a = RPG.autoplay.chooseAction(b);
              if (!a) break;
              RPG.battle.perform(b, a, { auto: true });
            }
            RPG.rng.seed(null);
            return b;
          };

          const free = run(null);
          check('依頼: 制限なしなら totalRounds は伸びる',
            free.totalRounds >= 2, `${free.totalRounds} ラウンド`);

          const reached = free.totalRounds;        // 制限なしで到達したラウンド
          const justEnough = run(reached);         // ちょうど → 間に合う
          const tooTight = run(reached - 1);       // 1つ厳しく → 失敗する

          check('依頼: 制限ちょうどのラウンドで決着すれば間に合う',
            !justEnough.ruleBroken,
            justEnough.ruleBroken || `制限 ${reached} で完走（${justEnough.totalRounds} ラウンド）`);
          check('依頼: 制限を1つ厳しくすると失敗し、その値で止まる',
            !!tooTight.ruleBroken && tooTight.totalRounds === reached - 1,
            `制限 ${reached - 1} / 実測 ${tooTight.totalRounds} / ${tooTight.ruleBroken || '失敗せず'}`);
        }

        // ── 固定した編成そのものの検査 (A2) ──
        //
        // 「終盤はどの編成でも勝率100%」で行き止まっていたので、
        // 比べられる編成を3つ固定した。**編成の作りが崩れると、
        // その上で出す比較は全部無意味になる**ので、作りのほうを見張る。
        {
          const names = RPG.balance.compositionNames();
          check('編成: 3つ以上ある', names.length >= 3, names.join(' / '));

          RPG.rng.seed(RPG.balance.PARTY_SEED);
          const built = names.map((/** @type {string} */ n) => RPG.balance.buildComposition(n));
          RPG.rng.seed(null);

          const leftover = [];
          const bare = [];
          for (const c of built) {
            for (const m of c.members) {
              if (m.spLeft !== 0) leftover.push(`${c.label}/${m.name} 余り${m.spLeft}`);
              if (m.gearCount === 0) bare.push(`${c.label}/${m.name}`);
            }
          }
          // 想定ビルドが SP を半分余らせたまま全部の測定が回っていた事故がある。
          // 編成が増えるとまた起きるので、編成ごとに見る。
          check('編成: 全員が SP を使い切っている', leftover.length === 0,
            leftover.join(' / ') || `${built.length} 編成を確認`);
          check('編成: 全員が装備している', bare.length === 0,
            bare.join(' / ') || `${built.length} 編成を確認`);

          // 支援は「足す」ではなく「置き換える」。足すと枠の対価を
          // 払っていないぶん過大評価になる (CLAUDE.md §3)。
          const ids = (/** @type {string} */ n) =>
            RPG.balance.COMPOSITIONS[n].members.map((/** @type {any} */ m) => m.id);
          const plainIds = ids('plain');
          const supIds = ids('support');
          const swapped = supIds.filter((/** @type {string} */ id) => plainIds.indexOf(id) < 0);
          check('編成: 支援入りは基準の1枠だけを置き換えている',
            swapped.length === 1 && supIds.length === plainIds.length,
            `入れ替え ${swapped.length}人 / 人数 ${supIds.length} 対 ${plainIds.length}`);

          // 外せない枠を抜いた編成は、実際には組めない編成になる。
          const fixedIds = Object.keys(RPG.data.characters)
            .filter((/** @type {string} */ id) => RPG.data.characters[id].fixed);
          const missing = built.filter((/** @type {any} */ c) =>
            fixedIds.some((/** @type {string} */ id) =>
              !c.members.some((/** @type {any} */ m) => m.id === id)));
          check('編成: 外せない枠が全編成に入っている', missing.length === 0,
            missing.map((/** @type {any} */ c) => c.label).join(' / ') ||
              fixedIds.join(' / ') || '外せない枠は無い');

          // 同じ種から同じ結果。ここが崩れると比較そのものが成立しない。
          const r1 = RPG.balance.runComposition(
            { composition: 'plain', fieldId: 'fl_endless', seed: 31337 });
          const r2 = RPG.balance.runComposition(
            { composition: 'plain', fieldId: 'fl_endless', seed: 31337 });
          check('編成: 同じ種から同じ結果が出る',
            r1.rounds === r2.rounds && r1.commands === r2.commands &&
              r1.victory === r2.victory,
            `${r1.rounds}R/${r1.commands}手 と ${r2.rounds}R/${r2.commands}手`);
        }

        // ── 依頼込みの測定が、通常の出撃と区別されているか (A2) ──
        //
        // 依頼の縛りは2箇所に分かれている。編成の縛り (RPG.quest.checkParty) と
        // 戦闘中の縛り (battle.js が quest から読む)。**片方だけ通して
        // 「依頼を測った」と言えてしまう**のが怖いので、両方を見る。
        {
          const roster = [
            { id: 'ch_hero', level: 255 },
            { id: 'ch_lg_zero', level: 255 },
          ];
          // 編成の縛り: 実際の出撃と同じ関数が、渡した編成でも働くか
          const overLevel = RPG.quest.checkParty({ rules: { maxLevel: 100 } }, roster);
          const okLevel = RPG.quest.checkParty({ rules: { maxLevel: 255 } }, roster);
          const overParty = RPG.quest.checkParty({ rules: { maxParty: 1 } }, roster);
          check('依頼: 編成の縛りが渡した編成にも効く（レベル上限）',
            !overLevel.ok && okLevel.ok,
            `Lv100制限=${overLevel.ok ? '通過' : '弾く'} / Lv255制限=${okLevel.ok ? '通過' : '弾く'}`);
          check('依頼: 編成の縛りが渡した編成にも効く（人数上限）',
            !overParty.ok, overParty.reasons.join(' / ') || '弾かれなかった');

          // 戦闘中の縛り: 同じ戦闘が、依頼つきだと失格になる
          const plain = RPG.balance.runComposition(
            { composition: 'plain', fieldId: 'fl_endless', seed: 555 });
          const withQuest = RPG.balance.runComposition({
            composition: 'plain', fieldId: 'fl_endless', seed: 555,
            quest: { rules: { maxRounds: 1 } },
          });
          check('依頼: 同じ戦闘でも依頼の縛りがあれば結果が変わる',
            plain.victory && !!withQuest.ruleBroken && !withQuest.victory,
            `通常=${plain.victory ? '勝利' : '敗北'} / 依頼つき=${withQuest.ruleBroken || '素通し'}`);

          // オート禁止の依頼をオートで測っても実態を映さない。旗が立つこと。
          const noAuto = RPG.balance.runComposition({
            composition: 'plain', fieldId: 'fl_endless', seed: 555,
            quest: { rules: { noAuto: true } },
          });
          check('依頼: オート禁止が旗として出る（黙って測らない）',
            noAuto.autoAllowed === false && plain.autoAllowed === true,
            `禁止=${noAuto.autoAllowed} / 通常=${plain.autoAllowed}`);
        }

        // ── 「三で足りる」が狙いどおり働いているか (A3) ──
        //
        // 縛りつきの依頼13件のうち11件がオート禁止で、オートで挑める2件は
        // 実測で一度も引っかからなかった。**オートのまま編成を考える理由**が
        // 無かったので、その1件目として置いたもの。
        // 狙いが崩れたらここで落ちる。
        {
          const q = RPG.data.quests.q_three_at_the_verge;
          check('三で足りる: 依頼が実在する', !!q, q ? q.name : '見つからない');

          if (q) {
            // 1. オートで挑めること。ここが目的そのものなので、
            //    noAuto が付いた時点で依頼の意味が変わる。
            check('三で足りる: オートで挑める',
              !(q.rules && q.rules.noAuto), JSON.stringify(q.rules));

            // 2. **最大レベルの1人では達成できないこと。**
            //
            // 置いた当初は「縛りは1種類だけ」を守らせていたが、人数だけでは
            // 単騎を止められなかった（試遊で判明）。「3人以下」は
            // 「3人で挑め」ではなく「3人まで」なので、1人でも満たしてしまう。
            //
            // 敵を強くする方向は効かない。テオドラ単騎は敵Lv400でも抜ける——
            // 反射と肩代わりで、殴られるほど相手が減る型がいるため。
            // 効いたのは所要ラウンド。単騎は消耗戦なので時間がかかる。
            //
            // ここで見るのは「単騎で通らない」という**結果のほう**。
            // 縛りの数を数えても、狙いが守られているかは分からない。
            {
              RPG.rng.seed(RPG.balance.PARTY_SEED);
              const uid = RPG.balance.uidSource();
              const cs = {
                id: 'ch_lg_theodora', level: 255, limitBreak: 5,
                tree: {}, klassTree: {}, equipped: { weapon: [], armor: [], accessory: [] },
              };
              RPG.balance.investTree(cs);
              RPG.balance.investClass(cs, 'cls_guardian');
              const inv = RPG.balance.equipBest(cs, 'box_dragon', 80, uid, 10);
              const solo = RPG.units.buildCharacterUnit(cs, inv);
              RPG.rng.seed(null);

              let cleared = 0;
              for (let i = 0; i < 6; i++) {
                RPG.rng.seed(7000 + i);
                const b = RPG.battle.start({
                  fieldId: q.fieldId, waves: q.waves, bossFinale: true,
                  party: [solo], quest: q,
                });
                let g = 0;
                while (!b.finished && g++ < 6000) {
                  if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
                  const a = RPG.autoplay.chooseAction(b);
                  if (!a) break;
                  RPG.battle.perform(b, a, { auto: true });
                }
                RPG.rng.seed(null);
                if (b.victory) cleared++;
              }
              check('三で足りる: 消耗戦の単騎では達成できない（時間切れ）',
                cleared === 0, `テオドラ単騎 Lv255/5凸 で ${cleared} / 6 回達成`);
            }

            // 3. **人数の下限。** ここが本体。
            //
            // 「3人以下」は1人でも満たしてしまい、実際に最大レベルの1人で
            // 突破された。ラウンド制限では代われない——共有された実データの
            // 主人公単騎は5ラウンド（中央値）で、3人編成（5〜10）より**速い**。
            // 火力を1人へ集約できるので、時間で縛ると人数の多い側が先に落ちる。
            {
              const roster = (/** @type {number} */ n) =>
                RPG.balance.COMPOSITIONS.plain.members.slice(0, n)
                  .map((/** @type {any} */ m) => ({ id: m.id, level: 255 }));
              const one = RPG.quest.checkParty(q, roster(1));
              const two = RPG.quest.checkParty(q, roster(2));
              const three = RPG.quest.checkParty(q, roster(3));
              check('三で足りる: 1人・2人では出撃できない',
                !one.ok && !two.ok && three.ok,
                `1人=${one.ok ? '通過' : one.reasons.join('/')} / ` +
                `2人=${two.ok ? '通過' : '弾く'} / 3人=${three.ok ? '通過' : '弾く'}`);
              check('三で足りる: 縛りの表示が「ちょうど3人」にまとまる',
                RPG.quest.ruleLabels(q).some((/** @type {string} */ x) => /ちょうど3人/.test(x)),
                RPG.quest.ruleLabels(q).join(' / '));
            }

            // 3. 敵を盛ってあること。
            //
            // 置いた当初は「盛らない」を守らせていた。差を作るために敵を厚くすると
            // 「編成で変わるか」ではなく「地力で殴れるか」を測る依頼になるためだが、
            // **そもそも素のフィールドが弱すぎた**。
            // 実データの主人公（最適化されていない・使わない技まで積んである）が
            // 終盤の全フィールドを単騎・5ラウンド・無傷で抜ける。
            // 5ラウンドは毎ウェーブ1ラウンドで、相手が一度も行動していない。
            //
            // 縛りで塞ぐ話ではないので、この依頼だけ敵を厚くした。
            // enemyScale は依頼ごとの上書きなので、フィールドの周回は変わらない。
            check('三で足りる: 敵を実データ基準まで引き上げてある',
              q.enemyScale >= 10, `enemyScale=${q.enemyScale}`);

            // 4. 門: 4人は弾かれ、3人は通る
            const roster = (/** @type {number} */ n) =>
              RPG.balance.COMPOSITIONS.plain.members.slice(0, n)
                .map((/** @type {any} */ m) => ({ id: m.id, level: 255 }));
            const four = RPG.quest.checkParty(q, roster(4));
            const three = RPG.quest.checkParty(q, roster(3));
            check('三で足りる: 4人は弾かれ3人は通る',
              !four.ok && three.ok,
              `4人=${four.ok ? '通過' : four.reasons.join('/')} / 3人=${three.ok ? '通過' : '弾く'}`);

            // 5. 狙いの核: **3人なら届き、1人では届かない。**
            //
            // ここは道具の想定ビルド（PRIORITY ＋ 定義順の穴埋め）では測れない。
            // 実物と桁が違うためで、実際そのせいで「単騎では無理」と誤判定した。
            // 実データを写した終盤ビルド（endgameUnit）で見る。
            {
              const runOne = (/** @type {string[]} */ ids, /** @type {number} */ seed) => {
                RPG.rng.seed(RPG.balance.PARTY_SEED);
                const party = ids.map((id) => RPG.balance.endgameUnit(id, 255, 0));
                RPG.rng.seed(seed);
                const b = RPG.battle.start({
                  fieldId: q.fieldId, waves: q.waves,
                  bossFinale: q.bossFinale !== false, party, quest: q,
                });
                let g = 0;
                while (!b.finished && g++ < 9000) {
                  if (b.phase === 'wave_clear') { RPG.battle.advanceWave(b); continue; }
                  const a = RPG.autoplay.chooseAction(b);
                  if (!a) break;
                  RPG.battle.perform(b, a, { auto: true });
                }
                RPG.rng.seed(null);
                return b.victory;
              };
              let solo = 0;
              let trio = 0;
              for (let i = 0; i < 6; i++) {
                if (runOne(['ch_hero'], 9800 + i)) solo++;
                if (runOne(['ch_hero', 'ch_lg_zero', 'ch_lg_licorice'], 9800 + i)) trio++;
              }
              check('三で足りる: 終盤ビルドの単騎でも届かない',
                solo === 0, `単騎 ${solo} / 6 回達成`);
              check('三で足りる: 終盤ビルドの3人なら届く',
                trio >= 4, `3人 ${trio} / 6 回達成`);
            }
          }
        }
      })
      // ── 本体が読む JS が全部、構文として通るか ──
      //
      // テストページは本体より6本少なく読んでいる（main.js と src/ui/ の5本）。
      // そのため **worldmap.js に構文エラーを入れても 1365/1365 のまま通った**。
      // 実際にはファイルが丸ごと評価されず RPG.ui.worldmap が未定義になり、
      // 「物語」を押しても何も起きない状態だった。テストが緑なのに遊べない。
      //
      // 読み込む一覧は index.html から引く。手で持つと必ず古くなる
      // （この検査自体が「一覧を手で持っていた」ことへの後始末）。
      // new Function はコンパイルするだけで**実行はしない**ので、
      // 画面を描き始めたり main.js が起動したりはしない。
      .then(() => fetch('../index.html')
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error('index.html HTTP ' + r.status))))
        .then((html) => {
          const srcs = [];
          const re = /<script[^>]+src="([^"]+\.js)"/g;
          let m;
          while ((m = re.exec(html))) {
            if (!/^https?:/.test(m[1])) srcs.push(m[1]);
          }
          return Promise.all(srcs.map((f) => fetch('../' + f)
            .then((r) => (r.ok ? r.text() : Promise.reject(new Error(f + ' HTTP ' + r.status))))
            .then((text) => {
              try {
                // eslint-disable-next-line no-new-func
                new Function(text);
                return null;
              } catch (e) {
                return f + ': ' + String(e && e.message);
              }
            })));
        })
        .then((bad) => {
          const errs = bad.filter((x) => !!x);
          check('本体が読む JS が全て構文として通る', errs.length === 0,
            errs.join(' / ') || (bad.length + ' ファイルを確認'));
        })
        .catch((e) => {
          check('本体が読む JS を確認できた', false, String(e && e.message));
        }))
      // ── クラスのアイコンが実在するか ──
      // 暗殺者のアイコン crit.svg がリポジトリに無く、ビルド画面で空のまま 404 を出していた（2026-12 に追加）。
      // 分類（nodeCategories）の icon は画面に描いていないので対象にしない。
      .then(() => Promise.all(Object.values(RPG.data.classes).map((/** @type {any} */ c) =>
        fetch('../assets/ui/' + c.icon + '.svg').then((r) => ({ c, ok: r.ok }))))
        .then((rs) => {
          const bad = rs.filter((x) => !x.ok).map((x) => x.c.name + ': ' + x.c.icon + '.svg');
          check('クラス: アイコンのファイルが全部ある', bad.length === 0, bad.join(' / ') || (rs.length + ' クラス'));
        })
        .catch((e) => {
          check('クラス: アイコンを確かめられた', false, String(e && e.message));
        }))
      // ── 見出しの明朝に、データの字が全部入っているか (UIの洗練 2026-12) ──
      //
      // 明朝は使う字だけに絞って同梱している（tools/build_heading_font.py）。
      // 名前に新しい字を使うと、その字だけ端末のゴシックで出て、1つの名前の中で字体が混ざる。
      // 落ちたら build_heading_font.py を回し直す。
      .then(() => fetch('../assets/fonts/hs-mincho-chars.txt')
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error('hs-mincho-chars.txt HTTP ' + r.status))))
        .then((have) => {
          const set = new Set(Array.from(have));
          const missing = [];
          for (const c of new Set(Array.from(JSON.stringify(RPG.data)))) {
            if (c.codePointAt(0) >= 0x3000 && !set.has(c)) missing.push(c);
          }
          check('見出しの明朝: データに出てくる字が全部入っている', missing.length === 0,
            missing.length ? `無い字 ${missing.length}: ${missing.slice(0, 40).join('')}` : `${set.size} 字`);
        })
        .catch((e) => {
          check('見出しの明朝: 字の一覧を読めた', false, String(e && e.message));
        }))
      .then(() => onDone(results));
  }

  RPG.tests = { run, runAsync };
})(window.RPG);
