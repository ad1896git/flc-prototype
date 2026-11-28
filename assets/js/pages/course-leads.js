window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  document.addEventListener('DOMContentLoaded', function () {
    const path = 'admin/course-leads.html';
    if (FLC.guard.decide(path, FLC.guard.currentAccount()).action !== 'allow') return;
    const data = FLC.data.courseDesign, esc = FLC.util.escapeHtml;
    const code = value => '<small class="flc-code">' + esc(value) + '</small>';
    const users = [...FLC.ACCOUNTS, ...data.users];
    const person = id => users.find(row => row.id === id)?.name || id;
    const active = courseId => FLC.store.collection('course_lead_grants').list().filter(row =>
      row.course_id === courseId && (row.valid_to == null || Date.parse(row.valid_to) > FLC.time.now()));
    const source = value => esc(value === 'sync' ? '同步' : '手工') + ' ' + code(value);
    const courseText = row => esc(row.name) + ' ' + code(row.id);
    const notice = document.getElementById('lead-notice');
    function render() {
      const isOp = location.hash === '#op';
      document.getElementById('lead-list').hidden = isOp;
      document.getElementById('op').hidden = !isOp;
      document.getElementById('lead-list').innerHTML = '<div class="flc-table-wrap"><table><caption>课程负责人</caption>' +
        '<thead><tr><th>课程</th><th>当前负责人 / 来源</th><th>已应用的快照序号</th><th>操作</th></tr></thead><tbody>' +
        data.courses.map(row => {
          const state = data.syncStates.find(item => item.course_id === row.id);
          return '<tr><th scope="row">' + courseText(row) + '</th><td>' + (active(row.id).map(grant =>
            esc(person(grant.user_id)) + ' ' + code(grant.user_id) + ' · ' + source(grant.source)).join('<br>') || '暂无负责人') +
            '</td><td>' + esc(state ? state.last_seq : '尚未同步') + '</td><td><a href="?course=' +
            esc(encodeURIComponent(row.id)) + '#op">授予 / 收回</a></td></tr>';
        }).join('') + '</tbody></table></div>';
      if (!isOp) return;
      const id = new URLSearchParams(location.search).get('course') || data.courses[0].id;
      const course = data.courses.find(row => row.id === id);
      const op = document.getElementById('op');
      if (!course) { op.innerHTML = '<a href="course-leads.html">返回列表</a><p>未找到</p>'; return; }
      const managed = data.syncStates.some(row => row.course_id === id);
      op.innerHTML = '<a href="course-leads.html">返回列表</a><h2>' + courseText(course) + '</h2>' +
        (managed ? '<p class="flc-alert">课程已进入名单同步，手工授予与收回都被拒绝。' + code('COURSE_LEAD_SYNC_MANAGED') + '</p>' : '') +
        '<form id="lead-form"><label for="lead-user">授予对象</label><select id="lead-user" aria-describedby="lead-notice">' +
        users.map(row => '<option value="' + esc(row.id) + '">' + esc(row.name + ' · ' + row.id) + '</option>').join('') +
        '</select><button type="submit">手工授予</button></form><h3>当前负责人</h3>' +
        (active(id).map(row => '<p>' + esc(person(row.user_id)) + ' ' + code(row.user_id) + ' · ' + source(row.source) +
          ' <button type="button" data-revoke="' + esc(row.user_id) + '">收回</button></p>').join('') || '<p>暂无负责人</p>');
      function apply(userId, revoke) {
        const actor = FLC.guard.currentAccount();
        if (FLC.guard.decide(path, actor).action !== 'allow') return;
        const result = revoke ? FLC.courseDesign.revokeLead(actor, userId, id) : FLC.courseDesign.assignLead(actor, userId, id);
        notice.innerHTML = esc(result.ok ? (revoke ? '已收回，列表已更新并写入审计。' : '已授予，列表已更新并写入审计。') :
          result.message + '；请通过名单同步管理，等待完整快照。') + (result.code ? ' ' + code(result.code) : '');
        render();
      }
      document.getElementById('lead-form').addEventListener('submit', function (event) {
        event.preventDefault();
        const userId = document.getElementById('lead-user').value;
        if (users.some(row => row.id === userId)) apply(userId, false);
      });
      op.querySelectorAll('[data-revoke]').forEach(button => button.addEventListener('click', () => apply(button.dataset.revoke, true)));
    }
    const labels = { partial: '只增不撤', source_conflict: '来源冲突', unattributed: '不可归属' };
    document.getElementById('sync-results').innerHTML = '<h2>同步隔离区（虚构演示）</h2>' + data.syncResults.map(row =>
      '<article class="flc-card"><h3>' + esc(labels[row.result]) + ' ' + code(row.result) + '</h3><p>' +
      esc(row.course_id ? data.courses.find(item => item.id === row.course_id)?.name : '该快照的所有课程') + '</p><p>' +
      esc(row.message) + '</p></article>').join('');
    window.addEventListener('hashchange', function () { notice.textContent = ''; render(); });
    render();
  });
})(window.FLC);
