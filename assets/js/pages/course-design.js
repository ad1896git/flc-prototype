window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  document.addEventListener('DOMContentLoaded', function () {
    const actor = FLC.guard.currentAccount();
    if (FLC.guard.decide('teacher/course-design.html', actor).action !== 'allow') return;
    const root = document.getElementById('design-page'), api = FLC.courseDesign, data = FLC.data.courseDesign;
    const esc = FLC.util.escapeHtml, code = value => '<code>' + esc(value) + '</code>';
    const col = name => FLC.store.collection(name);
    const courseId = new URLSearchParams(location.search).get('course') || 'course-demo';
    const course = data.courses.find(row => row.id === courseId);
    const manage = () => api.canManage(actor, courseId);
    const admin = actor.roles.some(row => row.role === 'center_admin');
    const versions = () => col('course_designs').list().filter(row => row.course_id === courseId && api.canView(actor, row));
    const designFor = id => versions().find(row => row.id === id);
    const current = id => col('offering_design_bindings').list().find(row => row.offering_id === id && row.valid_to === null);
    const person = id => FLC.ACCOUNTS.find(row => row.id === id)?.name || id || '—';
    const json = value => '<pre>' + esc(JSON.stringify(value, null, 2)) + '</pre>';
    const link = (params = {}, hash = '') => '?' + new URLSearchParams(Object.assign({ course: courseId }, params)).toString() + hash;
    const btn = (action, id, label) => '<button type="button" data-action="' + esc(action) + '" data-id="' + esc(id) + '">' + esc(label) + '</button>';
    let receipt = null, scanTimer = null;
    function message(result, target = 'notice', focus = false) {
      const node = document.getElementById(target);
      if (!node) return;
      node.className = result.ok ? 'flc-alert' : 'flc-alert flc-alert-danger';
      node.innerHTML = esc(result.message || '操作成功') + (result.code ? ' ' + code(result.code) : '') +
        (result.violations?.length ? '<ul>' + result.violations.map(row => '<li>' + code('rule=' + row.rule) + ' ' + code('path=' + row.path) + ' ' + esc(row.message) + '</li>').join('') + '</ul>' : '');
      if (focus) {
        node.tabIndex = -1;
        node.focus({ preventScroll: true });
        node.scrollIntoView({ block: 'start' });
      }
    }
    function notFound() { root.innerHTML = '<p class="flc-alert">未找到</p>'; }
    function renderAudit() {
      const node = document.getElementById('design-audit');
      if (!node) return;
      const ids = new Set(versions().map(row => row.id));
      node.innerHTML = col('audit').list().filter(row => row.action === 'course_design.view_document' && ids.has(row.target_id))
        .map(row => '<li>' + code(row.action) + ' ' + esc(person(row.actor_id)) + ' · ' + esc(row.occurred_at) + ' · ' + code(row.target_id) + '</li>').join('') || '<li>暂无完整文档访问记录</li>';
    }
    function bindingsView() {
      const rows = data.offerings.filter(row => row.course_id === courseId);
      const published = versions().filter(row => row.status === 'published');
      const target = col('course_design_counters').get(courseId)?.autobind_design_id;
      return '<section class="flc-card"><h2>教学班绑定状态</h2>' + (manage() ? btn('scan', '', '模拟后台扫描') : '') +
        '<div id="scan-notice" role="status" aria-live="polite"></div><div class="design-offerings">' + rows.map(row => {
          const binding = current(row.id), bound = binding && designFor(binding.design_id);
          const alternatives = published.filter(item => item.id !== binding?.design_id);
          const preferred = alternatives.find(item => item.id === target) || alternatives[0];
          const historical = col('offering_design_bindings').list().filter(item => item.offering_id === row.id);
          const ended = !api.termNotEnded(row);
          const state = ended ? '学期已结束' : binding ? '已绑定' : target ? '待绑定' : '暂无绑定';
          return '<article class="design-offering"><h3>' + esc(row.name) + ' ' + code(row.id) + '</h3><p>' + esc(row.term?.name || row.term_id || '未提供学期') + ' · ' + esc(row.teacher_name) +
            '</p><div data-binding-summary="' + esc(row.id) + '"><p>当前绑定：' + (bound ? 'v' + esc(bound.version) : '—') + ' · <strong>' + esc(state) + '</strong></p>' +
            '<details><summary>绑定历史</summary>' + (historical.length ? historical.map(item => '<p>' + code(item.id) + ' → ' + code(item.design_id) + ' · ' + esc(item.reason) +
              ' · ' + esc(item.valid_from) + ' 至 ' + esc(item.valid_to || '当前') + '</p>').join('') : '<p>暂无绑定历史</p>') + '</details></div>' +
            (manage() ? '<form class="design-rebind" data-offering="' + esc(row.id) + '" data-expected="' + esc(binding?.id || '') + '">' +
              '<label>目标版本 <select name="design">' + published.map(item => '<option value="' + esc(item.id) + '"' + (item.id === preferred?.id ? ' selected' : '') + '>v' + esc(item.version) + '</option>').join('') + '</select></label>' +
              '<label>换绑原因（必填） <input name="reason" aria-describedby="rebind-' + esc(row.id) + '"></label>' +
              '<div class="flc-actions"><button type="submit">换绑</button>' + btn('concurrent', row.id, '模拟并发换绑') + '</div>' +
              '<div id="rebind-' + esc(row.id) + '" role="status" aria-live="polite">提交时校验页面读取的 ' + code('expected_binding_id') + '。</div></form>' : '') + '</article>';
        }).join('') + '</div></section>';
    }
    function listView() {
      const all = versions(), target = col('course_design_counters').get(courseId)?.autobind_design_id;
      return '<section class="flc-card"><h2>版本列表</h2><div class="flc-table-wrap"><table><thead><tr><th>版本 / 状态</th><th>导入人 / 时间</th><th>发布人 / 时间</th><th>查看' + (manage() ? '与操作' : '') + '</th></tr></thead><tbody>' +
        all.map(row => '<tr><td>v' + esc(row.version) + ' ' + esc({ draft: '草稿', published: '已发布', retired: '已退役' }[row.status]) + ' ' + code(row.status) +
          (row.id === target ? '<p>自动绑定目标</p>' : '') + '</td><td>' + esc(person(row.imported_by)) + '<br>' + esc(row.imported_at) + '</td><td>' +
          esc(person(row.published_by)) + '<br>' + esc(row.published_at || '—') + '</td><td><a href="' + esc(link({ id: row.id }, '#op')) + '">' +
          (manage() && row.status === 'draft' ? '逐项确认' : '查看锚点') + '</a>' + (manage() ? '<div class="flc-actions">' +
            (row.status === 'published' ? btn('retire', row.id, '退役') : row.status === 'draft' ? btn('delete', row.id, '删除草稿') : '') + '</div>' : '') + '</td></tr>').join('') +
        '</tbody></table></div></section>' +
        (manage() ? '<section class="flc-card"><h2>导入课程设计</h2><form id="import-form"><label>导入来源 <select id="import-source"><option value="sample-v2">sample-v2</option><option value="sample-bad">sample-bad</option><option value="text">粘贴 JSON 文本</option></select></label><label>JSON 文本（选择“粘贴 JSON 文本”后使用）<textarea id="import-text" rows="8" aria-describedby="notice"></textarea></label><button type="submit">校验并生成草稿</button></form></section>' : '') +
        '<section class="flc-card"><h2>版本差异</h2><form id="diff-form" class="flc-actions">' + ['a', 'b'].map((key, i) => '<label>' + (i ? '新版本' : '旧版本') + '<select name="' + key + '">' +
          all.map((row, j) => '<option value="' + esc(row.id) + '"' + (j === (i ? all.length - 1 : 0) ? ' selected' : '') + '>v' + esc(row.version) + '</option>').join('') + '</select></label>').join('') +
        '<button type="submit">查看差异</button></form></section>';
    }
    function anchorView(design) {
      const doc = design.document;
      const anchor = (item, title) => '<li><strong>' + esc(title) + '</strong>' + Object.entries(item).filter(([key]) => !['activities', 'probes'].includes(key)).map(([key, leaf]) =>
        '<details><summary>' + code(key) + ' ' + esc(JSON.stringify(leaf?.v ?? leaf)) + '</summary><p>来源片段 ' + code('src') + '</p>' + json(leaf?.src ?? '无来源片段') + '</details>').join('') + '</li>';
      const numbered = (rows, title) => rows.map((item, i) => ({ item, title: title + ' ' + (i + 1) }));
      const inModules = (key, title) => doc.M.modules.flatMap(module => module[key].map((item, i) => ({ item,
        title: '模块 ' + module.seq.v + ' · ' + module.name.v + ' / ' + title + ' ' + (i + 1) })));
      const groups = [['目标', 'objectives', numbered(doc.F.objectives, '目标')], ['核心任务', 'core_tasks', numbered(doc.F.core_tasks, '核心任务')],
        ['模块', 'modules', numbered(doc.M.modules, '模块')], ['活动', 'activities', inModules('activities', '活动')], ['探针', 'probes', inModules('probes', '探针')]];
      return '<section id="op" class="flc-card"><h2>逐项确认 · v' + esc(design.version) + ' ' + code(design.status) + '</h2><p>请核对每个锚点及其来源片段。</p>' +
        groups.map(([title, key, rows]) => '<h3>' + esc(title) + ' ' + code(key) + '</h3><ul class="design-anchors">' + rows.map(row => anchor(row.item, row.title)).join('') + '</ul>').join('') +
        (manage() && design.status === 'draft' ? '<form id="publish-form" data-id="' + esc(design.id) + '"><h3>发布前确认 warning</h3>' + design.validation.warnings.map(row =>
          '<label class="design-warning"><input type="checkbox" name="ack" value="' + esc(row.id) + '">我已确认：' + esc(row.message) + ' ' + code(row.id) + '</label>').join('') +
          '<p id="publish-help" role="status"></p><button id="publish-button" type="submit" aria-describedby="publish-help">确认并发布</button></form>' : '') +
        (manage() ? '<p>查看完整文档前会再次确认：此操作会被审计。</p>' + btn('document', design.id, '查看完整文档') + '<div id="full-document"></div>' : '') + '</section>';
    }
    function diffView(a, b) {
      const diff = api.diff(a, b);
      return '<section class="flc-card"><h2>版本差异 · v' + esc(a.version) + ' → v' + esc(b.version) + '</h2>' +
        [['objectives', '目标'], ['core_tasks', '核心任务'], ['modules', '模块'], ['probes', '探针']].map(([key, title]) => '<h3>' + title + ' ' + code(key) + '</h3>' +
          [['added', '新增'], ['removed', '删除'], ['modified', '修改']].map(([change, label]) => '<details' + (diff[key][change].length ? ' open' : '') + '><summary>' + label + ' ' + diff[key][change].length + '</summary>' + json(diff[key][change]) + '</details>').join('')).join('') +
        '<h3>探针候选匹配</h3><p class="flc-alert">仅供参考，不自动改写任务</p><p>按模块序号、探针类型、同类型内的次序匹配。</p>' + json(diff.probes.candidate_matches) + '</section>';
    }
    function renderReceipt() {
      if (!receipt || new URLSearchParams(location.search).get('id') !== receipt.design.id || designFor(receipt.design.id)?.status !== 'published') return '';
      const row = receipt.design;
      return '<section id="publish-receipt" tabindex="-1" class="flc-card"><h2>发布回执</h2><p>确认人：' + esc(person(row.published_by)) + ' · ' + esc(row.published_at) + '</p><p>已确认的 warning：' +
        row.acked_warnings.map(id => code(id) + ' ' + esc(row.validation.warnings.find(item => item.id === id)?.message || '')).join('、') + '</p><p>演示摘要 ' + code('canonical_digest') + '：' + code(row.canonical_digest) + '</p><p>发布时待绑定的教学班：' +
        (receipt.pending_offering_ids.map(code).join('、') || '无') + '</p><p>发布成功表示目标版本已确定。3 秒后自动模拟一次后台扫描，最新结果见绑定状态。</p></section>';
    }
    function render() {
      if (!course || (!manage() && !admin)) return notFound();
      const params = new URLSearchParams(location.search), id = params.get('id');
      const design = id && designFor(id), a = designFor(params.get('a')), b = designFor(params.get('b'));
      if ((id && !design) || (params.get('view') === 'diff' && (!a || !b))) return notFound();
      root.innerHTML = '<p>' + esc(course.name) + ' ' + code(courseId) + (manage() ? '' : ' · 中心管理员只读') + '</p><nav class="flc-actions"><a href="' + esc(link()) + '">返回版本列表</a></nav>' +
        '<div id="notice" role="status" aria-live="polite"></div>' + renderReceipt() +
        (params.get('view') === 'diff' ? diffView(a, b) : design ? anchorView(design) : listView()) +
        '<div id="bindings-panel">' + bindingsView() + '</div>' +
        (manage() ? '<section class="flc-card"><h2>完整文档访问审计</h2><ul id="design-audit"></ul></section>' : '');
      publishReady(); renderAudit();
    }
    function navigate(params, hash = '') {
      receipt = null;
      history.pushState(null, '', link(params, hash)); render();
      if (hash) document.getElementById('op')?.scrollIntoView();
    }
    function publishReady() {
      const form = document.getElementById('publish-form');
      if (!form) return;
      const remaining = form.querySelectorAll('input[name="ack"]:not(:checked)').length;
      document.getElementById('publish-button').disabled = remaining > 0;
      document.getElementById('publish-help').textContent = remaining ? '还有 ' + remaining + ' 条 warning 未确认，全部勾选后才可发布。' : '全部 warning 已确认，可以发布。';
    }
    function refreshBindings() {
      // Keep manual selections, reason text, focus and result messages intact.
      const fresh = document.createElement('div');
      fresh.innerHTML = bindingsView();
      root.querySelectorAll('[data-binding-summary]').forEach(node => {
        const replacement = Array.from(fresh.querySelectorAll('[data-binding-summary]')).find(item => item.dataset.bindingSummary === node.dataset.bindingSummary);
        const open = node.querySelector('details').open;
        node.innerHTML = replacement.innerHTML;
        node.querySelector('details').open = open;
      });
      root.querySelectorAll('.design-rebind').forEach(form => {
        form.dataset.expected = current(form.dataset.offering)?.id || '';
        const select = form.querySelector('select[name="design"]');
        if (!select || select.dataset.manual) return;
        const replacement = Array.from(fresh.querySelectorAll('.design-rebind')).find(item => item.dataset.offering === form.dataset.offering);
        const fallback = replacement?.querySelector('select[name="design"]')?.value;
        if (fallback) select.value = fallback;
      });
    }
    function scan() {
      if (!manage()) return;
      const result = api.scanAutobind(courseId);
      refreshBindings();
      message({ ok: result.ok, message: '后台扫描完成，本次绑定 ' + result.results.filter(row => row.bound).length + ' 个教学班。' }, 'scan-notice');
    }
    function rebind(form, concurrent) {
      const offeringId = form.dataset.offering, expected = form.dataset.expected || null;
      const fields = new FormData(form), id = fields.get('design'), reason = fields.get('reason');
      if (!manage()) return;
      let first = null;
      if (concurrent && reason.trim()) {
        first = api.rebind(offeringId, id, expected, '模拟另一位操作者提交的换绑', actor);
        if (!first.ok) return message(first, 'rebind-' + offeringId);
      }
      const result = api.rebind(offeringId, id, expected, reason, actor);
      message(result, 'rebind-' + offeringId);
      if (result.ok || first?.ok) {
        const stale = (first || result).stale_task_ids.map(id => col('tasks').get(id)).filter(Boolean);
        delete form.querySelector('select[name="design"]').dataset.manual;
        refreshBindings();
        const node = document.getElementById('rebind-' + offeringId);
        node.innerHTML += '<p>' + (first ? '第一次换绑已生效，当前绑定已刷新；第二次使用旧绑定提交的结果见上方。' : '换绑成功。') +
          '已发布任务不受影响。</p><p>以下草稿需要重新选择探针：</p>' + (stale.length ? '<ul>' + stale.map(row => '<li>' + esc(row.title) + ' ' + code(row.id) + '</li>').join('') + '</ul>' : '<p>无</p>');
      }
    }
    root.addEventListener('change', function (event) {
      if (event.target.matches('.design-rebind select[name="design"]')) event.target.dataset.manual = 'true';
      publishReady();
    });
    root.addEventListener('submit', function (event) {
      event.preventDefault();
      const form = event.target;
      if (form.id === 'diff-form') { const fields = new FormData(form); return navigate({ view: 'diff', a: fields.get('a'), b: fields.get('b') }); }
      if (!manage()) return;
      if (form.matches('.design-rebind')) return rebind(form, false);
      if (form.id === 'import-form') {
        const source = document.getElementById('import-source').value;
        const input = source === 'text' ? document.getElementById('import-text').value : JSON.stringify(data.samples[source]);
        let doc;
        try { doc = JSON.parse(input); } catch (_) {
          return message({ ok: false, code: 'COURSE_DESIGN_INVALID', message: 'JSON 文本无法解析', violations: [{ rule: 'json', path: '$', message: '请输入合法 JSON 文本' }] }, 'notice', true);
        }
        const result = api.importDesign(courseId, doc, actor);
        if (!result.ok) return message(result, 'notice', true);
        navigate({ id: result.design.id }, '#op');
      }
      if (form.id === 'publish-form') {
        const result = api.publish(form.dataset.id, new FormData(form).getAll('ack'), actor);
        if (!result.ok) return message(result);
        receipt = result; render();
        document.getElementById('publish-receipt')?.focus();
        clearTimeout(scanTimer); scanTimer = setTimeout(scan, 3000);
      }
    });
    root.addEventListener('click', function (event) {
      const button = event.target.closest('button[data-action]');
      if (!button || !manage()) return;
      const { action, id } = button.dataset;
      if (action === 'scan') return scan();
      if (action === 'concurrent') return rebind(button.closest('form'), true);
      if (action === 'document') {
        if (!window.confirm('此操作会被审计。确认查看完整文档？')) return;
        const design = designFor(id);
        if (!design) return message({ ok: false, code: 'NOT_FOUND', message: '未找到' });
        const result = api.documentFor(actor, design);
        if (!result.ok) return message(result);
        document.getElementById('full-document').innerHTML = json(result.document); renderAudit();
      }
      if (action === 'retire' || action === 'delete') {
        if (!window.confirm(action === 'retire' ? '确认退役此版本？现有绑定和已发布任务保留。' : '确认删除此草稿？版本号不会回收。')) return;
        const result = action === 'retire' ? api.retire(id, actor) : api.deleteDraft(id, actor);
        receipt = null; render(); message(result);
      }
    });
    window.addEventListener('popstate', function () { receipt = null; render(); });
    render();
  });
})(window.FLC);
