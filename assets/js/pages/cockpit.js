window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  // Input rows are already frozen per offering; never combine objectives across versions.
  function aggregate(rows, courseIds, termId, metricCode) {
    const classes = rows.filter(row => courseIds.includes(row.course_id) && row.term_id === termId && row.metric_code === metricCode);
    const totals = classes.reduce((sum, row) => {
      const weight = row.denominator;
      if (weight > 0) {
        // Summing numerators equals denominator-weighted rates, without a floating-point round trip.
        sum.weighted += row.numerator;
        sum.denominator += weight;
      }
      return sum;
    }, { weighted: 0, denominator: 0 });
    return { numerator: totals.weighted, denominator: totals.denominator,
      value: totals.denominator > 0 ? totals.weighted / totals.denominator : null };
  }
  FLC.cockpitDesign = { aggregate };
  document.addEventListener('DOMContentLoaded', function () {
    const path = 'admin/cockpit.html';
    if (FLC.guard.decide(path, FLC.guard.currentAccount()).action !== 'allow') return;
    const esc = FLC.util.escapeHtml;
    const data = FLC.data.analytics;
    const list = document.getElementById('list-view');
    const op = document.getElementById('op');
    const account = FLC.guard.currentAccount();
    const admin = account.roles.some(entry => entry.role === 'center_admin');
    const leader = !admin && account.roles.some(entry => entry.role === 'leader');
    const leadOnly = !admin && !leader;
    const designData = FLC.data.courseDesign;
    const designRoot = document.getElementById('design-metrics');
    let termId = designData.terms[0].id;
    const metrics = [
      { code: 'design.task_probe_coverage', name: '任务—探针关联率',
        definition: '按教学班计算：学期末有绑定的教学班中，关联了探针的已发布任务 ÷ 已发布任务；按教学班的已发布任务数加权汇总到课程。' },
      { code: 'design.objective_evidence_coverage', name: '目标证据覆盖率',
        definition: '按教学班计算：该班学期末绑定版本的目标中，至少有一个已发布任务关联、且该任务有结构化证据留存的目标 ÷ 该版本的目标数；按教学班的目标数加权汇总到课程。' }
    ];
    function designReport() {
      const actor = FLC.guard.currentAccount();
      const courses = designData.courses.filter(row => !leadOnly || FLC.courseDesign.canManage(actor, row.id));
      const groups = leader ? [{ name: '全校聚合', ids: courses.map(row => row.id) }] :
        courses.map(row => ({ name: row.name, ids: [row.id], id: row.id }));
      const code = value => '<small class="flc-code">' + esc(value) + '</small>';
      designRoot.innerHTML = '<h2>课程设计指标</h2><p><strong>第二期 2C 起计算（2A 起产生数据）</strong></p>' +
        '<p>虚构期末聚合快照，不从当前任务实时计算。口径版本 v1.4；质量 A（系统自动采集，演示值）。' +
        '分子与分母为任务数或目标数，不是学生人数；本区仅显示课程级结果，领导仅见全校聚合。</p>' +
        '<label for="design-term">统计学期</label><select id="design-term">' + designData.terms.map(row =>
          '<option value="' + esc(row.id) + '"' + (row.id === termId ? ' selected' : '') + '>' + esc(row.name) + '</option>').join('') + '</select>' +
        '<details><summary>口径说明（设计 §6.18.1）</summary>' + metrics.map(metric => '<p>' + esc(metric.name) + ' ' +
          code(metric.code) + '：' + esc(metric.definition) + '</p>').join('') +
        '<p>学期区间为 Asia/Shanghai 的起始日零时至结束日次日零时的半开区间。按绑定历史取学期末仍开放的版本，无绑定的班不进入分母。' +
        '任务取学期末之前最后一条状态日志，已发布 ' + code('published') + ' 或已结束 ' + code('closed') +
        '；结构化证据要求至少一条提交时间不晚于学期末。</p>' +
        '<p>期中换绑的旧目标按编号对齐到期末版本，期末版本不存在的编号不计；目标键为 ' + code('(design_id, objective_code)') +
        '，不跨版本合并目标。各班先计算比例，再分别以已发布任务数、目标数加权；分母为零显示“不适用”。' +
        '不同学期分开汇总；全校聚合继续按相同分母加权。</p></details>' +
        (groups.length ? groups.map(group => '<section class="flc-card"><h3>' + esc(group.name) + (group.id ? ' ' + code(group.id) : '') +
          '</h3><div class="analytics-grid">' + metrics.map(metric => {
            const result = aggregate(designData.metricValues, group.ids, termId, metric.code);
            return '<article><h4>' + esc(metric.name) + ' ' + code(metric.code) + '</h4><p class="analytics-value">' +
              esc(result.value === null ? '不适用' : (result.value * 100).toFixed(1) + '%') + '</p><p>' +
              esc(result.value === null ? '分母为零：该学期没有可计入的期末快照。' :
                '加权分子 / 分母：' + result.numerator + ' / ' + result.denominator) + '</p></article>';
          }).join('') + '</div></section>').join('') : '<p>暂无本人负责课程的指标。</p>');
      document.getElementById('design-term').addEventListener('change', function (event) {
        termId = event.target.value;
        designReport();
        document.getElementById('design-term').focus();
      });
    }
    designReport();
    if (leadOnly) {
      document.getElementById('page-note').textContent = '仅展示本人负责课程的两项课程设计指标。';
      list.hidden = true;
      op.hidden = true;
      return;
    }
    if (leader) {
      document.getElementById('page-note').textContent = '校院领导只看聚合指标，不能下钻到个人';
    }
    // Query the full partition before applying any display filter.
    const answers = data.questions.filter(q => q.metric_code).map(q => FLC.analytics.answerQuery(q.id, data.catalog));
    let campus = '';
    let college = '';
    let queryId = FLC.util.param('id') || data.questions[0].id;
    const displayValue = row => row.suppressed ? '样本过少，已抑制' : (row.value * 100).toFixed(1) + '%';
    const dimension = row => row.dims.campus || row.dims.college;
    const visible = row => (!campus || !row.dims.campus || row.dims.campus === campus) &&
      (!college || !row.dims.college || row.dims.college === college);
    function options(key, selected) {
      const values = Array.from(new Set(answers.flatMap(answer => answer.rows.map(row => row.dims[key])).filter(Boolean)));
      return '<option value="">全部</option>' + values.map(value => '<option value="' + esc(value) + '"' +
        (value === selected ? ' selected' : '') + '>' + esc(value) + '</option>').join('');
    }
    function figure(title, rows, line) {
      const items = rows.map(row => row.suppressed ? { label: line ? row.period : dimension(row), suppressed: true } :
        { label: line ? row.period : dimension(row), n: row.n, value: Number((row.value * 100).toFixed(1)) });
      return '<section class="analytics-chart flc-card"><h3>' + esc(title) + '（%）</h3>' +
        '<div class="flc-actions"><button type="button" data-mode="plot" aria-pressed="true">图表</button>' +
        '<button type="button" data-mode="table" aria-pressed="false">数据表</button></div>' +
        '<div class="analytics-plot" data-panel="plot">' + (line ? FLC.analytics.lineSvg(items) : FLC.analytics.barSvg(items)) + '</div>' +
        '<div class="flc-table-wrap" data-panel="table" hidden><table><caption>' + esc(title) + '</caption>' +
        '<thead><tr><th>期次</th><th>校区 / 学院</th><th>指标值</th><th>样本数</th><th>口径版本 / 质量</th></tr></thead><tbody>' +
        rows.map(row => '<tr><td>' + esc(row.period) + '</td><th scope="row">' + esc(dimension(row)) + '</th><td>' +
          esc(displayValue(row)) + '</td><td>' + esc(row.suppressed ? '已抑制' : row.n) + '</td><td>' +
          esc(row.def_version + ' / ' + row.quality) + '</td></tr>').join('') + '</tbody></table></div></section>';
    }
    function report(answer, cards, applyFilters = true) {
      const rows = answer.rows.filter(row => !applyFilters || visible(row));
      if (!rows.length) return '<p>当前筛选没有聚合数据。</p>';
      const latest = rows.map(row => row.period).sort().slice(-1)[0];
      const metric = answer.metric;
      const isTrend = metric.code === 'ai.declaration_rate';
      return '<h2>' + esc(metric.name) + '</h2><p><code>' + esc(metric.code) + '</code></p><p>口径：' + esc(metric.definition) + '</p>' +
        (cards ? '<div class="analytics-grid">' + rows.filter(row => row.period === latest).map(row =>
          '<article class="flc-card"><h3>' + esc(dimension(row)) + '</h3><p class="analytics-value' +
          (row.suppressed ? ' analytics-suppressed' : '') + '">' + esc(displayValue(row)) + '</p><p>' + esc(row.period) +
          ' · 口径 v' + esc(row.def_version) + ' · 质量 ' + esc(row.quality) + '</p></article>').join('') + '</div>' : '') +
        (isTrend ? Array.from(new Set(rows.map(dimension))).map(label =>
          figure(metric.name + ' · ' + label, rows.filter(row => dimension(row) === label).sort((a, b) => a.period.localeCompare(b.period)), true)).join('') :
          figure(metric.name, rows.filter(row => row.period === latest), false));
    }
    function render() {
      const isOp = location.hash === '#op';
      list.hidden = isOp;
      op.hidden = !isOp;
      list.innerHTML = '<div class="flc-actions"><a class="flc-button" href="#op">指标目录查询</a></div>' +
        '<div class="analytics-toolbar"><label>校区<select id="campus-filter">' + options('campus', campus) + '</select></label>' +
        '<label>学院<select id="college-filter">' + options('college', college) + '</select></label></div>' +
        '<p class="analytics-muted">筛选仅影响带该维度的指标。仅披露 n ≥ ' + esc(data.config.minN) +
        '【建议值】且通过互补抑制的结果；不展示总计。质量 A 表示系统自动采集（本页为虚构演示值）。</p>' +
        answers.map(answer => report(answer, true)).join('');
      ['campus', 'college'].forEach(key => document.getElementById(key + '-filter').addEventListener('change', function (event) {
        if (key === 'campus') campus = event.target.value;
        else college = event.target.value;
        render();
        document.getElementById(key + '-filter').focus();
      }));
      op.innerHTML = '<div class="flc-actions"><a href="cockpit.html">返回列表</a></div><h2>自然语言查询（预置示意）</h2>' +
        '<p>只能选择预置问题；目录外问题用于演示拒绝，不执行自由文本查询。结果采用完整聚合范围，列表筛选不影响此处。</p>' +
        '<form id="query-form"><label for="question">预置问题</label><div class="analytics-toolbar"><select id="question" aria-describedby="query-result">' +
        data.questions.map(q => '<option value="' + esc(q.id) + '"' + (q.id === queryId ? ' selected' : '') + '>' + esc(q.text) + '</option>').join('') +
        '</select><button type="submit">查询</button></div></form><p id="query-result" role="status" aria-live="polite"></p><div id="query-report"></div>';
      if (!data.questions.some(q => q.id === queryId)) {
        document.getElementById('question').selectedIndex = -1;
        document.getElementById('query-result').textContent = '未找到指定问题。仅支持指标目录内的查询';
      }
      document.getElementById('query-form').addEventListener('submit', function (event) {
        event.preventDefault();
        queryId = document.getElementById('question').value;
        const current = FLC.guard.currentAccount();
        const result = FLC.guard.decide(path, current).action === 'allow' ?
          FLC.analytics.answerQuery(queryId, data.catalog) : { ok: false, message: '当前账号无权查询。' };
        document.getElementById('query-result').textContent = result.ok ? '查询完成：仅返回指标目录内的聚合结果。' : result.message;
        document.getElementById('query-report').innerHTML = result.ok ? report(result, false, false) : '';
      });
    }
    document.querySelector('main').addEventListener('click', function (event) {
      const button = event.target.closest('button[data-mode]');
      if (!button) return;
      const chart = button.closest('.analytics-chart');
      chart.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== button.dataset.mode; });
      chart.querySelectorAll('[data-mode]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    });
    window.addEventListener('hashchange', render);
    render();
  });
})(window.FLC);
