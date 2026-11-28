window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  document.addEventListener('DOMContentLoaded', function () {
    const actor = FLC.guard.currentAccount();
    if (FLC.guard.decide('teacher/offering-design.html', actor).action !== 'allow') return;
    const api = FLC.courseDesign, esc = FLC.util.escapeHtml;
    const col = name => FLC.store.collection(name);
    const root = document.getElementById('design-page');
    const code = value => '<small class="flc-code">' + esc(value) + '</small>';
    const categories = { cognitive: '认知', values: '价值', generic: '通用' };
    function render() {
      const params = new URLSearchParams(window.location.search);
      const offeringId = params.get('offering') || 'off-demo';
      const offering = [...FLC.data.courseDesign.offerings, ...FLC.data.teacher.offerings]
        .find(item => item.id === offeringId);
      const teaches = offering && (offering.teacher_id === actor.id || actor.roles.some(role =>
        role.role === 'teacher' && role.scope_type === 'course_offering' && role.scope_id === offeringId));
      const notFound = () => { root.innerHTML = '<p role="alert">未找到</p>'; };
      if (!teaches) { notFound(); return; }
      const history = col('offering_design_bindings').list().filter(item => item.offering_id === offeringId);
      const binding = history.find(item => item.valid_to === null);
      const referenced = col('tasks').list().filter(item => item.offering_id === offeringId).map(item => item.design_id);
      const readable = design => design && (binding?.design_id === design.id || referenced.includes(design.id)) &&
        api.canView(actor, design, offeringId);
      const link = design => 'offering-design.html?offering=' + esc(encodeURIComponent(offeringId)) + '&amp;id=' + esc(encodeURIComponent(design.id));
      const requested = params.has('id') ? params.get('id') : params.get('design');
      const design = col('course_designs').get(requested ?? binding?.design_id);
      if ((requested !== null || binding) && !readable(design)) { notFound(); return; }
      const bound = col('course_designs').get(binding?.design_id);
      root.innerHTML = '<section class="flc-card"><h2>' + esc(offering.name) + ' ' + code(offeringId) + '</h2><p>' +
        (bound ? '当前绑定：<a href="' + link(bound) + '">v' + esc(bound.version) + '</a> ' + code(binding.id) : '本班尚未绑定课程设计') +
        '</p><h3>绑定历史</h3>' + (history.length ? '<ul>' + history.map(item => {
          const version = col('course_designs').get(item.design_id);
          return '<li>' + (readable(version) ? '<a href="' + link(version) + '">v' + esc(version.version) + '</a>' : code(item.design_id)) +
            ' · ' + esc(item.valid_from) + ' 至 ' + esc(item.valid_to || '当前') + ' · 原因：' + esc(item.reason) + '</li>';
        }).join('') + '</ul>' : '<p>暂无绑定历史</p>') + '</section>';
      if (!design) return;
      const anchors = api.project(design.document);
      const objective = item => '<li>' + code(item.code) + ' ' + esc(categories[item.category] || item.category) + ' ' + code(item.category) + '：' + esc(item.text) + '</li>';
      root.insertAdjacentHTML('beforeend', '<section class="flc-card"><h2>只读版本 v' + esc(design.version) + ' · ' +
        esc({ published: '已发布', retired: '已退役' }[design.status]) + ' ' + code(design.status) + '</h2><h3>目标</h3><ul>' +
        anchors.objectives.map(objective).join('') + '</ul><h3>核心任务</h3><ul>' + anchors.core_tasks.map(item =>
          '<li>' + code(item.code) + ' ' + esc(item.title) + '</li>').join('') + '</ul><h3>模块与评价探针</h3><ul class="design-anchors">' +
        anchors.modules.map(module => '<li><strong>' + esc(module.seq) + ' · ' + esc(module.name) + '</strong><p>核心任务：' +
          esc((module.tasks || []).join('、')) + '</p><ul>' + anchors.probes.filter(probe => probe.module_seq === module.seq).map(probe =>
          '<li>' + esc(probe.probe_type) + ' ' + code('probe_type') + ' · ' + esc(probe.score) + ' 分 ' + code('score') +
          '<ul>' + anchors.objectives.filter(item => probe.objectives.includes(item.code)).map(objective).join('') + '</ul></li>').join('') +
          '</ul></li>').join('') + '</ul></section><section class="flc-card"><h2>完整文档</h2><p id="document-notice">查看完整文档会记录审计；已去掉大纲全文 ' +
        code('_meta.text') + '。</p><button id="view-document" type="button" aria-describedby="document-notice">查看完整文档（写入审计）</button><pre id="design-document" hidden></pre></section>');
      document.getElementById('view-document').addEventListener('click', function () {
        const latest = col('course_designs').get(design.id);
        const current = col('offering_design_bindings').list().find(item => item.offering_id === offeringId && item.valid_to === null);
        const cited = col('tasks').list().some(item => item.offering_id === offeringId && item.design_id === design.id);
        if (!(current?.design_id === design.id || cited) || !api.canView(actor, latest, offeringId)) { notFound(); return; }
        const result = api.documentFor(actor, latest);
        if (!result.ok) { notFound(); return; }
        const output = document.getElementById('design-document');
        output.textContent = JSON.stringify(result.document, null, 2);
        output.hidden = false;
      });
    }
    render();
    window.addEventListener('pageshow', render);
    window.addEventListener('storage', render);
  });
})(window.FLC);
