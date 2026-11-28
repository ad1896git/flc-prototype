window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  const data = FLC.data.courseDesign;
  const collection = name => FLC.store.collection(name);
  const designs = () => collection('course_designs');
  const bindings = () => collection('offering_design_bindings');
  const counters = () => collection('course_design_counters');
  const grants = () => collection('course_lead_grants');
  const tasks = () => collection('tasks');
  const clone = value => JSON.parse(JSON.stringify(value));
  const norm = value => typeof value === 'string' ? value.normalize('NFC').replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '') : value;
  const value = leaf => norm(leaf && leaf.v);
  const array = items => Array.isArray(items) ? items : [];
  const iso = () => new Date(FLC.time.now()).toISOString();
  const actorId = actor => typeof actor === 'string' ? actor : actor && actor.id;
  const account = actor => typeof actor === 'string' ? (FLC.ACCOUNTS || []).find(item => item.id === actor) : actor;
  const hasRole = (actor, role) => array((account(actor) || {}).roles).some(item => item.role === role);
  const fail = (code, message) => ({ ok: false, code, message });
  const missing = () => fail('NOT_FOUND', '未找到');
  const stateConflict = () => fail('COURSE_DESIGN_STATE_CONFLICT', '课程设计状态不允许此操作');
  function audit(action, actor, target, result, details = {}) {
    FLC.audit.log({ action, actor_id: actorId(actor) || null, target_id: target,
      result: result.ok ? 'success' : 'denied', details: Object.assign({ code: result.code || null }, details) });
    return result;
  }
  function stable(obj) {
    if (Array.isArray(obj)) return obj.map(stable);
    if (obj && typeof obj === 'object') return Object.fromEntries(Object.keys(obj).sort().map(key => [key, stable(obj[key])]));
    return obj;
  }
  const digest = doc => 'demo-' + FLC.pseudo(JSON.stringify(stable(doc)), 'course-design').split(':')[1];
  const course = id => data.courses.find(item => item.id === id);
  const offering = id => data.offerings.find(item => item.id === id);
  const current = id => bindings().list().find(item => item.offering_id === id && item.valid_to === null) || null;
  function termNotEnded(item) {
    const term = item && (item.term || data.terms.find(entry => entry.id === item.term_id));
    if (!term) return false;
    const stamp = input => /^\d{4}-\d{2}-\d{2}$/.test(input || '') ? Date.parse(input + 'T00:00:00+08:00') : Date.parse(input);
    const end = stamp(term.end_date || term.ends_at) + 86400000;
    return Number.isFinite(end) && FLC.time.now() < end;
  }
  function canManage(actor, courseId) {
    return !!actorId(actor) && !!course(courseId) && grants().list().some(item => item.user_id === actorId(actor) &&
      item.course_id === courseId && (item.valid_to == null || Date.parse(item.valid_to) > FLC.time.now()));
  }

  function validate(doc, courseRecord) {
    const violations = [], warnings = [];
    const add = (rule, path, message) => violations.push({ rule, path, message });
    const warn = (id, message) => warnings.push({ id, message });
    if (!doc || doc._meta?.schema !== data.schemaId) add('schema', '_meta.schema', '未登记的课程设计 schema');
    function leaf(obj, key, path, type, required = true) {
      const item = obj && obj[key], at = path + '.' + key;
      if (!required && item === undefined) return undefined;
      if (!item || typeof item !== 'object' || Array.isArray(item) || !['v', 's', 'src'].every(k => Object.hasOwnProperty.call(item, k)) ||
          !['e', 'i', 'm'].includes(item.s) || (item.s === 'm' && item.v !== null)) {
        add('envelope', at, '字段必须封装为 {v,s,src}'); return undefined;
      }
      if (required && item.s !== 'e') add('status', at, '必需字段必须为显式值 e');
      if (item.s !== 'e') return undefined;
      const val = value(item);
      if ((type === 'array' && (!Array.isArray(val) || !val.length || val.some(x => typeof x !== 'string' || !norm(x)))) ||
          (type !== 'array' && (typeof val !== type || (type === 'string' && !val)))) {
        add('envelope', at, '字段类型错误或值为空'); return undefined;
      }
      return type === 'array' ? val.map(norm) : val;
    }
    const lists = (items, path) => {
      if (!Array.isArray(items) || !items.length) add('envelope', path, '必需集合不能为空');
      return array(items);
    };
    const unique = (items, path) => { if (new Set(items).size !== items.length) add('unique', path, '编号或引用不得重复'); };
    const number = (n, path, min, max, integer = false) => {
      if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max ||
          !(integer ? Number.isInteger(n) : /^\d+(\.\d)?$/.test(String(n)))) add('range', path, '数值超出范围或精度');
    };
    const os = lists(doc?.F?.objectives, 'F.objectives').map((item, i) => {
      const path = 'F.objectives[' + i + ']';
      const code = leaf(item, 'code', path, 'string');
      const category = leaf(item, 'category', path, 'string');
      leaf(item, 'text', path, 'string'); leaf(item, 'short_name', path, 'string', false);
      if (!['cognitive', 'values', 'generic'].includes(category)) add('enum', path + '.category', '目标类别不在枚举中');
      return code;
    }).filter(code => code !== undefined);
    const ts = lists(doc?.F?.core_tasks, 'F.core_tasks').map((item, i) => {
      const path = 'F.core_tasks[' + i + ']';
      leaf(item, 'title', path, 'string'); return leaf(item, 'code', path, 'string');
    }).filter(code => code !== undefined);
    unique(os, 'F.objectives'); unique(ts, 'F.core_tasks');
    const covered = new Set(), seqs = [];
    let scores = 0, hours = 0;
    lists(doc?.M?.modules, 'M.modules').forEach((item, i) => {
      const path = 'M.modules[' + i + ']';
      const seq = leaf(item, 'seq', path, 'number');
      if (seq !== undefined) seqs.push(seq);
      number(seq, path + '.seq', 1, 1000, true);
      leaf(item, 'name', path, 'string');
      const refs = leaf(item, 'tasks', path, 'array') || []; unique(refs, path + '.tasks');
      refs.forEach(code => { if (!ts.includes(code)) add('ref', path + '.tasks', '核心任务编号不存在'); });
      let moduleHours = 0;
      lists(item?.activities, path + '.activities').forEach((a, j) => {
        const at = path + '.activities[' + j + ']'; leaf(a, 'strategy', at, 'string');
        const h = leaf(a, 'hours', at, 'number'); number(h, at + '.hours', 0.1, 9999.9);
        if (Number.isFinite(h)) moduleHours += Math.round(h * 10);
      });
      hours += moduleHours;
      if (moduleHours > 99999) add('range', path + '.activities', '模块学时合计超过9999.9');
      lists(item?.probes, path + '.probes').forEach((p, j) => {
        const at = path + '.probes[' + j + ']'; leaf(p, 'type', at, 'string');
        const score = leaf(p, 'score', at, 'number'); number(score, at + '.score', 0, 100);
        if (Number.isFinite(score)) scores += Math.round(score * 10);
        const refs = leaf(p, 'objectives', at, 'array') || []; unique(refs, at + '.objectives');
        refs.forEach(code => { covered.add(code); if (!os.includes(code)) add('ref', at + '.objectives', '目标编号不存在'); });
      });
    });
    unique(seqs, 'M.modules');
    if (scores !== 1000) add('score_sum', 'M.modules', '探针分值合计必须为100');
    os.forEach(code => { if (!covered.has(code)) add('coverage', 'F.objectives', '目标 ' + code + ' 未被探针覆盖'); });
    const profile = doc?.I?.course_profile || {};
    ['hours_total', 'hours_project'].forEach(key => {
      if (profile[key]?.s !== 'e' || Math.round(value(profile[key]) * 10) !== hours) warn('hours.' + key, '教学日历学时合计与 ' + key + ' 不一致');
    });
    const weights = array(doc?.F?.assessment_scheme).reduce((sum, item) => {
      const weight = value(item?.weight);
      return sum + (Number.isFinite(weight) ? Math.round(weight * 10) : NaN);
    }, 0);
    if (weights !== 1000) warn('assessment.weights', '考核权重合计不为100');
    if (profile.name?.s !== 'e' || value(profile.name) !== norm(courseRecord?.name)) warn('course.name', '课程名称与归属课程不一致');
    return { violations, warnings };
  }

  function project(doc) {
    const fields = (item, keys) => Object.fromEntries(keys.filter(key => item[key]?.s === 'e').map(key => {
      const val = value(item[key]); return [key, Array.isArray(val) ? val.map(norm) : val];
    }));
    const objectives = array(doc?.F?.objectives).map(item => Object.assign({ id: 'objective-' + value(item.code) }, fields(item, ['code', 'category', 'text', 'short_name'])));
    const core_tasks = array(doc?.F?.core_tasks).map(item => Object.assign({ id: 'core-task-' + value(item.code) }, fields(item, ['code', 'title'])));
    const activities = [], probes = [];
    const modules = array(doc?.M?.modules).map(item => {
      const module_seq = value(item.seq);
      array(item.activities).forEach((a, j) => activities.push(Object.assign({ id: 'activity-' + module_seq + '-' + (j + 1), module_seq, seq: j + 1 }, fields(a, ['strategy', 'hours']))));
      array(item.probes).forEach((p, j) => {
        const row = Object.assign({ id: 'probe-' + module_seq + '-' + (j + 1), module_seq, seq: j + 1 }, fields(p, ['score', 'objectives']));
        row.probe_type = value(p.type); row.objectives = array(row.objectives).map(norm); probes.push(row);
      });
      return Object.assign({ id: 'module-' + module_seq, hours: activities.filter(a => a.module_seq === module_seq).reduce((sum, a) => sum + Math.round(a.hours * 10), 0) / 10 },
        fields(item, ['seq', 'name', 'tasks']));
    });
    return { objectives, core_tasks, modules, activities, probes };
  }

  function importDesign(courseId, doc, actor) {
    const done = result => audit('course_design.import', actor, result.design?.id || courseId, result,
      { course_id: courseId, version: result.design?.version });
    if (!canManage(actor, courseId)) return done(missing());
    const validation = validate(doc, course(courseId));
    if (validation.violations.length) return done(Object.assign(fail(validation.violations.some(v => v.rule === 'schema') ? 'COURSE_DESIGN_SCHEMA_UNSUPPORTED' : 'COURSE_DESIGN_INVALID', '课程设计校验失败'), validation));
    const counter = counters().get(courseId) || { id: courseId, course_id: courseId, last_version: 0, autobind_design_id: null };
    const version = counter.last_version + 1;
    const design = { id: 'cd-' + courseId + '-v' + version, course_id: courseId, version, status: 'draft',
      schema_id: doc._meta.schema, document: clone(doc), validation, imported_by: actorId(actor), imported_at: iso(),
      published_by: null, published_at: null, acked_warnings: [], canonical_digest: digest(doc), retired_at: null };
    designs().upsert(design); counters().upsert(Object.assign({}, counter, { last_version: version }));
    return done({ ok: true, design });
  }
  const pending = courseId => data.offerings.filter(item => item.course_id === courseId && termNotEnded(item) && !current(item.id));
  function publish(id, acks, actor) {
    const design = designs().get(id);
    const done = result => audit('course_design.publish', actor, id, result, { version: design?.version, acked_warnings: result.design?.acked_warnings });
    if (!design || !canManage(actor, design.course_id)) return done(missing());
    if (design.status !== 'draft') return done(stateConflict());
    const validation = validate(design.document, course(design.course_id));
    if (validation.violations.length) return done(Object.assign(fail('COURSE_DESIGN_INVALID', '课程设计校验失败'), validation));
    const ids = validation.warnings.map(item => item.id);
    if (!Array.isArray(acks) || new Set(acks).size !== ids.length || acks.some(id => !ids.includes(id))) return done(fail('COURSE_DESIGN_WARNINGS_UNACKED', '必须确认且仅确认当前全部 warning'));
    const published = designs().update(id, { status: 'published', published_by: actorId(actor), published_at: iso(), acked_warnings: ids, canonical_digest: digest(design.document) });
    counters().update(design.course_id, { autobind_design_id: id });
    return done({ ok: true, design: published, pending_offering_ids: pending(design.course_id).map(item => item.id) });
  }
  function newBinding(item, designId, reason, actor, time) {
    let seq = bindings().list().length + 1, id;
    do { id = 'binding-' + item.id + '-' + seq++; } while (bindings().get(id));
    return { id, offering_id: item.id, design_id: designId, valid_from: time, valid_to: null, reason, actor_id: actorId(actor) || null };
  }
  function autobind(offeringId) {
    const item = offering(offeringId), existing = current(offeringId);
    const done = result => audit('course_design.rebind', null, offeringId, result,
      { automatic: true, old_binding_id: null, new_binding_id: result.binding?.id, reason: '自动绑定' });
    if (!item) return done(missing());
    if (existing || !termNotEnded(item)) return { ok: true, binding: existing, bound: false };
    const target = designs().get(counters().get(item.course_id)?.autobind_design_id);
    if (!target || target.status !== 'published' || target.course_id !== item.course_id) return { ok: true, binding: null, bound: false };
    const binding = newBinding(item, target.id, '自动绑定', null, iso()); bindings().upsert(binding);
    return done({ ok: true, binding, bound: true });
  }
  function scanAutobind(courseId) {
    return { ok: true, results: pending(courseId).map(item => autobind(item.id)) };
  }
  function retire(id, actor) {
    const design = designs().get(id), done = result => audit('course_design.retire', actor, id, result, { version: design?.version });
    if (!design || !canManage(actor, design.course_id)) return done(missing());
    if (design.status !== 'published') return done(stateConflict());
    const retired = designs().update(id, { status: 'retired', retired_at: iso() });
    if (counters().get(design.course_id)?.autobind_design_id === id) counters().update(design.course_id, { autobind_design_id: null });
    return done({ ok: true, design: retired });
  }
  function rebind(offeringId, designId, expectedBindingId, reason, actor) {
    const item = offering(offeringId), design = designs().get(designId), old = current(offeringId);
    const done = result => audit('course_design.rebind', actor, offeringId, result,
      { old_binding_id: old?.id || null, new_binding_id: result.binding?.id, reason: typeof reason === 'string' ? reason : null });
    if (!item || !canManage(actor, item.course_id) || !design || design.course_id !== item.course_id) return done(missing());
    if (typeof reason !== 'string' || !norm(reason)) return done(fail('COURSE_DESIGN_REASON_REQUIRED', '换绑原因必填'));
    if ((old?.id || null) !== expectedBindingId) return done(fail('COURSE_DESIGN_BINDING_CONFLICT', '当前绑定已改变'));
    if (old?.design_id === designId) return done(fail('COURSE_DESIGN_REBIND_NOOP', '目标就是当前版本'));
    if (!termNotEnded(item)) return done(fail('COURSE_DESIGN_TERM_ENDED', '学期已结束或缺少有效结束日期'));
    if (design.status !== 'published') return done(stateConflict());
    const time = iso(), binding = newBinding(item, designId, norm(reason), actor, time);
    if (old) bindings().update(old.id, { valid_to: time });
    bindings().upsert(binding);
    const stale_task_ids = tasks().list().filter(task => task.offering_id === offeringId && task.status === 'draft' &&
      task.course_probe_id && taskDesignState(task).needs_reselect).map(task => task.id);
    return done({ ok: true, binding, stale_task_ids });
  }
  function deleteDraft(id, actor) {
    const design = designs().get(id), done = result => audit('course_design.delete_draft', actor, id, result, { version: design?.version });
    if (!design || !canManage(actor, design.course_id)) return done(missing());
    if (design.status !== 'draft') return done(stateConflict());
    designs().remove(id); return done({ ok: true });
  }

  function teaches(actor, item) {
    const user = account(actor);
    return !!user && (item.teacher_id === user.id || array(user.roles).some(role => role.role === 'teacher' && role.scope_type === 'course_offering' && role.scope_id === item.id) ||
      array(FLC.SEED?.enrollments).some(row => row.user_id === user.id && row.offering_id === item.id && row.status === 'active' && ['instructor', 'ta'].includes(row.role)));
  }
  function canView(actor, design, offeringId) {
    if (!design) return false;
    if (canManage(actor, design.course_id)) return true;
    if (!['published', 'retired'].includes(design.status)) return false;
    if (hasRole(actor, 'center_admin')) return true;
    return data.offerings.some(item => (!offeringId || item.id === offeringId) && item.course_id === design.course_id && teaches(actor, item) &&
      (current(item.id)?.design_id === design.id || tasks().list().some(task => task.offering_id === item.id && task.design_id === design.id)));
  }
  function documentFor(actor, design) {
    if (!canView(actor, design)) return audit('course_design.view_document', actor, design?.id, missing());
    const document = clone(design.document);
    if (!canManage(actor, design.course_id) && !hasRole(actor, 'center_admin') && document._meta) delete document._meta.text;
    return audit('course_design.view_document', actor, design.id, { ok: true, document });
  }
  function taskDesignState(task) {
    const binding = bindings().get(task.design_binding_id), design = designs().get(binding?.design_id);
    const anchors = project(design?.document);
    const probe = anchors.probes.find(item => item.id === task.course_probe_id) || null;
    return { binding, probe, objectives: anchors.objectives.filter(item => probe?.objectives.includes(item.code)),
      needs_reselect: task.status === 'draft' && !!task.course_probe_id &&
        (!probe || !binding || binding.id !== current(task.offering_id)?.id) };
  }
  function diff(a, b) {
    const leftDoc = a?.document || a, rightDoc = b?.document || b;
    const before = project(leftDoc), after = project(rightDoc);
    function compare(left, right, key) {
      const l = new Map(left.map(item => [key(item), item])), r = new Map(right.map(item => [key(item), item]));
      return { added: right.filter(item => !l.has(key(item))), removed: left.filter(item => !r.has(key(item))),
        modified: right.filter(item => l.has(key(item)) && JSON.stringify(stable(l.get(key(item)))) !== JSON.stringify(stable(item)))
          .map(item => ({ key: key(item), before: l.get(key(item)), after: item })) };
    }
    function candidates(items, doc) {
      const counts = new Map();
      return items.map(item => {
        const group = JSON.stringify([item.module_seq, item.probe_type]), order = (counts.get(group) || 0) + 1;
        counts.set(group, order); const row = Object.assign({}, item); delete row.id; delete row.seq;
        const module = array(doc?.M?.modules).find(entry => value(entry.seq) === item.module_seq);
        const evidence = module?.probes?.[item.seq - 1]?.evidence;
        if (evidence?.s === 'e') row.evidence = value(evidence);
        return Object.assign(row, { match_key: JSON.stringify([item.module_seq, item.probe_type, order]) });
      });
    }
    const leftProbes = candidates(before.probes, leftDoc), rightProbes = candidates(after.probes, rightDoc);
    const probeDiff = compare(leftProbes, rightProbes, item => item.match_key);
    probeDiff.candidate_matches = rightProbes.filter(item => leftProbes.some(old => old.match_key === item.match_key))
      .map(item => ({ key: item.match_key, before: leftProbes.find(old => old.match_key === item.match_key), after: item }));
    return { objectives: compare(before.objectives, after.objectives, item => item.code),
      core_tasks: compare(before.core_tasks, after.core_tasks, item => item.code), modules: compare(before.modules, after.modules, item => item.seq),
      probes: probeDiff };
  }
  function ensureDemoLinks() {
    const changed = [];
    data.taskLinks.forEach(link => {
      const design = designs().get(link.design_id);
      const probe = project(design?.document).probes.find(item => item.module_seq === link.module_seq && item.seq === link.probe_seq);
      if (!probe) return;
      const { task_id, module_seq, probe_seq, ...defaults } = link;
      const old = tasks().get(task_id), patch = Object.assign({ id: task_id }, clone(defaults), { course_probe_id: probe.id });
      if (old?.status !== 'draft' && old) {
        const bindingStart = Date.parse(bindings().get(link.design_binding_id)?.valid_from);
        const taskOpen = Date.parse(old.open_at);
        patch.first_published_at = new Date(Math.max(Number.isFinite(taskOpen) ? taskOpen : FLC.time.now(),
          Number.isFinite(bindingStart) ? bindingStart : -Infinity)).toISOString();
      }
      const next = old ? Object.assign({}, old) : {};
      Object.entries(patch).forEach(([key, val]) => { if (!Object.hasOwnProperty.call(next, key)) next[key] = val; });
      if (!old || JSON.stringify(next) !== JSON.stringify(old)) { tasks().upsert(next); changed.push(next.id); }
    });
    const result = { ok: true, task_ids: changed };
    return changed.length ? audit('course_design.rebind', null, 'demo_links', result, { demo_links: true }) : result;
  }
  function changeLead(actor, userId, courseId, revoke) {
    const done = result => audit('course_lead.' + (revoke ? 'revoke' : 'grant'), actor, courseId, result, { user_id: userId, source: 'manual' });
    if (!hasRole(actor, 'center_admin')) return done(missing());
    if (!course(courseId)) return done(fail('COURSE_LEAD_SCOPE_INVALID', '课程不存在'));
    if (data.syncStates.some(item => item.course_id === courseId)) return done(fail('COURSE_LEAD_SYNC_MANAGED', '课程已进入名单同步'));
    const existing = grants().list().filter(item => item.user_id === userId && item.course_id === courseId);
    if (revoke) existing.forEach(item => grants().remove(item.id));
    else grants().upsert({ id: existing[0]?.id || 'grant-' + courseId + '-' + userId, user_id: userId, course_id: courseId, source: 'manual', valid_to: null });
    return done({ ok: true });
  }
  FLC.courseDesign = { validate, project, importDesign, publish, autobind, scanAutobind, retire, rebind, deleteDraft,
    diff, canView, canManage, documentFor, taskDesignState, ensureDemoLinks, termNotEnded,
    assignLead: (actor, userId, courseId) => changeLead(actor, userId, courseId, false),
    revokeLead: (actor, userId, courseId) => changeLead(actor, userId, courseId, true) };
  ensureDemoLinks();
})(window.FLC);
