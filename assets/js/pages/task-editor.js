window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  document.addEventListener('DOMContentLoaded', function () {
    if (FLC.guard.decide('teacher/task-editor.html', FLC.guard.currentAccount()).action !== 'allow') return;
    const account = FLC.guard.currentAccount();
    const editor = FLC.taskEditor;
    const tasks = FLC.store.collection('tasks');
    const data = FLC.data.teacher;
    const $ = id => document.getElementById(id);
    const escape = FLC.util.escapeHtml;
    const clone = value => JSON.parse(JSON.stringify(value));
    const labels = {
      task_kind: { practice: '实践', homework: '作业', quiz: '小测', exam: '考试', no_tool_assessment: '无工具测验',
        project: '项目', reflection: '反思', thesis: '论文', thesis_raw_data: '论文原始数据', lab_report: '实验报告' },
      scene: { self_study: '自习', collab: '协作', guidance: '指导', growth: '成长', practice: '实践' },
      icap_target: { active: '主动', constructive: '建构', interactive: '互动' },
      problem_type: { numeric: '数值', expression: '表达式', choice: '选择', short_answer: '简答', proof: '证明',
        code: '代码', design: '设计', essay: '论述', open_ended: '开放题' },
      companion_mode: { off: '关闭', guide: '引导', socratic: '苏格拉底', general: '通用' },
      evidence_required: { start: '起点', process: '过程', product: '成果', reflection: '反思', ai_use: 'AI 使用声明' },
      resource_formats: { text: '文本', video: '视频', audio: '音频', simulation: '仿真', slides: '幻灯片' },
      alt_submission_formats: { report: '报告', video: '视频', oral: '口述', poster: '海报', code: '代码', artifact: '实物' },
      status: { draft: '草稿', published: '已发布', closed: '已关闭' }
    };
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    let task = id ? tasks.get(id) : null;
    function alertMessage(message) {
      $('task-alert').textContent = message;
      $('task-alert').hidden = false;
      $('task-alert').focus();
    }
    if (params.has('id') && !task) {
      alertMessage('任务不存在，请返回我的课程选择任务。');
      return;
    }
    const offeringId = task ? task.offering_id : (params.get('offering') || 'off-demo');
    const offering = data.offerings.find(item => item.id === offeringId);
    if (!offering || offering.teacher_id !== account.id) {
      alertMessage(offering ? '无权管理该教学班的任务。' : '教学班不存在，请返回我的课程。');
      return;
    }
    if (!task) {
      let now = FLC.time.now();
      while (tasks.get(editor.newTaskId(now))) now += 1;
      task = { id: editor.newTaskId(now), offering_id: offeringId, created_by: account.id,
        title: '', description: '', task_kind: 'homework', scene: 'guidance', icap_target: 'constructive',
        observable_output: '', ai_boundary: 'restricted', companion_mode: editor.defaultMode('restricted'),
        attempt_first: true, evidence_required: ['product'], resource_formats: [], alt_submission_formats: ['report'],
        difficulty_tiers: 1, open_at: null, due_at: null, status: 'draft', policy_version: 1, problems: [] };
    }
    task = clone(task);
    let maxSeq = Math.max(task.problem_seq || 0, 0, ...task.problems.map(problem => problem.seq));
    const designApi = FLC.courseDesign;
    const col = name => FLC.store.collection(name);
    const currentBinding = () => col('offering_design_bindings').list()
      .find(item => item.offering_id === offeringId && item.valid_to === null) || null;
    const designContext = next => ({ binding: currentBinding(), state: designApi.taskDesignState(next) });
    let selectedModule = null;
    let suggestionModule = '', suggestionBindingId;
    let suggestion = null, selectedStrategy = '', manualGoal = '', manualScene = '';
    function renderDesign() {
      const binding = currentBinding();
      const state = designApi.taskDesignState(task);
      const frozen = !!task.first_published_at || task.status !== 'draft';
      const design = col('course_designs').get(frozen ? task.design_id : binding?.design_id);
      $('task-design-section').hidden = !binding && !task.design_binding_id;
      if ($('task-design-section').hidden) { renderSuggestionInputs(); return; }
      const code = value => '<small class="flc-code">' + escape(value) + '</small>';
      const anchors = designApi.project(design?.document);
      if (!frozen && selectedModule === null && state.probe && !state.needs_reselect) selectedModule = String(state.probe.module_seq);
      const categories = { cognitive: '认知', values: '价值', generic: '通用' };
      const detail = state.probe ? '<p>探针类型 ' + code('probe_type') + '：' + escape(state.probe.probe_type) +
        ' · 分值 ' + code('score') + '：' + escape(state.probe.score) + '</p><ul>' + state.objectives.map(item =>
          '<li>' + code(item.code) + ' ' + escape(categories[item.category] || item.category) + ' ' + code(item.category) + '：' + escape(item.text) + '</li>').join('') + '</ul>' : '<p>未关联探针。</p>';
      $('task-design-fields').innerHTML = '<p>版本：' + (design ? 'v' + escape(design.version) : '未绑定') + '</p>' +
        (state.needs_reselect ? '<p role="alert">课程设计已更新，请重新选择探针 ' + code('COURSE_DESIGN_BINDING_CONFLICT') + '</p><p>原关联探针：</p>' : '') +
        (frozen ? '<p>模块 ' + code('course_module') + '：' + escape(anchors.modules.find(item => item.seq === state.probe?.module_seq)?.name || '未关联') + '</p><p>发布后冻结 ' + code('TASK_DESIGN_FROZEN') + '；发布过的任务不能回到草稿 ' + code('TASK_STATUS_REGRESSION') + '</p>' :
          '<div class="teacher-field"><label for="design-module">模块 ' + code('course_module') + '</label><select id="design-module" aria-describedby="design-help task-alert"><option value="">请选择模块</option>' +
          anchors.modules.map(item => '<option value="' + escape(item.seq) + '"' + (String(item.seq) === selectedModule ? ' selected' : '') + '>' + escape(item.seq + ' · ' + item.name) + '</option>').join('') +
          '</select></div><div class="teacher-field"><label for="design-probe">评价探针（可不选） ' + code('course_probe_id') + '</label><select id="design-probe" aria-describedby="design-help task-alert"' + (!selectedModule ? ' disabled' : '') +
          '><option value="">不关联探针</option>' + anchors.probes.filter(item => String(item.module_seq) === selectedModule).map(item =>
            '<option value="' + escape(item.id) + '"' + (!state.needs_reselect && task.course_probe_id === item.id ? ' selected' : '') + '>' + escape(item.probe_type + ' · ' + item.score + ' 分') + '</option>').join('') +
          '</select></div><p id="design-help">先选模块，再选探针。没有关联探针仍可发布。</p>') + detail;
      renderSuggestionInputs();
      if (frozen) return;
      const clearProbe = () => {
        task.design_binding_id = null;
        task.design_id = null;
        task.course_probe_id = null;
      };
      $('design-module').addEventListener('change', function () {
        selectedModule = this.value;
        selectedStrategy = '';
        clearProbe();
        renderDesign();
        $('design-module').focus();
      });
      $('design-probe').addEventListener('change', function () {
        selectedStrategy = '';
        clearProbe();
        if (this.value) {
          task.design_binding_id = binding.id;
          task.design_id = binding.design_id;
          task.course_probe_id = this.value;
        }
        renderDesign();
        $('design-probe').focus();
      });
    }

    const form = $('task-form');
    const fields = new Map();
    const title = (text, code) => escape(text) + ' <small class="flc-code">' + escape(code) + '</small>';
    const suggestionPanel = document.createElement('fieldset');
    suggestionPanel.innerHTML = '<legend>AI 任务卡建议 <small class="flc-code">task_card</small></legend>' +
      '<p>演示：建议由规则生成，不调用真实模型。</p><div id="suggestion-inputs"></div>' +
      '<p id="suggestion-boundary"></p><button id="generate-suggestion" type="button" class="flc-secondary">AI 任务卡建议</button>' +
      '<div id="suggestion-result" aria-live="polite"></div>';
    $('task-design-section').after(suggestionPanel);
    function suggestionSource() {
      const binding = currentBinding();
      const design = col('course_designs').get(binding?.design_id);
      const anchors = designApi.project(design?.document);
      const frozen = !!task.first_published_at || task.status !== 'draft';
      const linkedProbe = task.design_binding_id === binding?.id && task.design_id === design?.id ?
        anchors.probes.find(item => item.id === task.course_probe_id) : null;
      return { binding, design, anchors, frozen, linkedProbe };
    }
    // Frozen tasks: reset the panel's own module when the offering's current binding changes.
    // Returns true when it reset, so callers can re-render the panel.
    function syncSuggestionModule() {
      const { binding, frozen, linkedProbe } = suggestionSource();
      if (!frozen || suggestionBindingId === (binding?.id || null)) return false;
      suggestionBindingId = binding?.id || null;
      suggestionModule = linkedProbe ? String(linkedProbe.module_seq) : '';
      selectedStrategy = '';
      return true;
    }
    function suggestionContext() {
      const { binding, design, anchors, frozen, linkedProbe } = suggestionSource();
      const moduleSeq = frozen ? suggestionModule : linkedProbe?.module_seq ?? selectedModule;
      const module = anchors.modules.find(item => String(item.seq) === String(moduleSeq));
      const probe = !frozen || String(linkedProbe?.module_seq) === suggestionModule ? linkedProbe : null;
      const strategies = editor.suggestionStrategies(anchors.activities, module?.seq);
      const strategy = strategies.some(item => item.strategy === selectedStrategy) ? selectedStrategy : strategies[0]?.strategy;
      const candidates = probe ? [probe] : anchors.probes.filter(item => item.module_seq === module?.seq);
      const explicit = leaf => leaf?.s === 'e' ? leaf.v : undefined;
      const rawModule = design?.document?.M?.modules?.find(item => explicit(item.seq) === module?.seq);
      const probes = candidates.map(item => {
        const raw = rawModule?.probes[item.seq - 1];
        return { ...item, probe_type: explicit(raw?.type), evidence: explicit(raw?.evidence) };
      });
      const codes = new Set(candidates.flatMap(item => item.objectives));
      const objectives = anchors.objectives.filter(item => codes.has(item.code) && typeof item.text === 'string');
      const usable = !!(design && design.status !== 'retired' && module && strategy && objectives.length &&
        FLC.data.courseDesign.strategyMapping.rows.some(item => item.strategy === strategy) &&
        probes.length && probes.every(item => typeof item.evidence === 'string' && typeof item.probe_type === 'string'));
      return { binding, design, module, strategies, strategy, probes, objectives, usable, frozen, modules: anchors.modules,
        course_probe_id: probe?.id || null, mapping: FLC.data.courseDesign.strategyMapping,
        goal: manualGoal, sceneText: manualScene };
    }
    function renderSuggestionInputs() {
      syncSuggestionModule();
      const context = suggestionContext();
      selectedStrategy = context.strategy || '';
      const moduleInput = context.frozen && context.binding ?
        '<label for="suggestion-module">建议使用的模块 ' + title('', 'course_module') + '</label>' +
        '<select id="suggestion-module" aria-describedby="suggestion-module-help"><option value="">请选择模块</option>' +
        context.modules.map(item => '<option value="' + escape(item.seq) + '"' + (String(item.seq) === suggestionModule ? ' selected' : '') + '>' +
          escape(item.seq + ' · ' + item.name) + '</option>').join('') + '</select>' +
        '<p id="suggestion-module-help">选项来自本班当前绑定版本，仅用于生成建议，任务的课程设计关联字段保持冻结。</p>' : '';
      $('suggestion-inputs').innerHTML = moduleInput + (context.usable ?
        '<p>模块：' + title(context.module.name, context.module.id) + '</p><label for="suggestion-strategy">教学策略 ' +
        title('', 'strategy') + '</label><select id="suggestion-strategy"><option value="">默认使用学时最多的策略</option>' +
        context.strategies.map(item => '<option value="' + escape(item.strategy) + '"' +
          (item.strategy === selectedStrategy ? ' selected' : '') + '>' + escape(item.strategy + ' · ' + item.hours + ' 学时') + '</option>').join('') + '</select>' :
        '<p>请选择模块或探针；没有可用课程设计输入时，填写课程目标和场景。</p>' +
        '<label for="suggestion-goal">课程目标</label><textarea id="suggestion-goal">' + escape(manualGoal) + '</textarea>' +
        '<label for="suggestion-scene">场景</label><textarea id="suggestion-scene">' + escape(manualScene) + '</textarea>');
      if ($('suggestion-module')) $('suggestion-module').addEventListener('change', function () {
        suggestionModule = this.value;
        selectedStrategy = '';
        renderSuggestionInputs();
        $('suggestion-module').focus();
      });
      if ($('suggestion-strategy')) $('suggestion-strategy').addEventListener('change', function () {
        selectedStrategy = this.value;
      });
      if ($('suggestion-goal')) {
        $('suggestion-goal').addEventListener('input', function () { manualGoal = this.value; });
        $('suggestion-scene').addEventListener('input', function () { manualScene = this.value; });
      }
    }
    function renderSuggestion() {
      const result = $('suggestion-result');
      const draft = suggestion;
      const list = (key, values) => values.map(value => title(labels[key][value] || value, value)).join('、');
      const basis = draft.basis;
      result.innerHTML = '<h3>建议内容</h3><p>学习场景 ' + title('', 'scene') + '：' + list('scene', [draft.scene]) +
        '<br>ICAP 目标 ' + title('', 'icap_target') + '：' + list('icap_target', [draft.icap_target]) +
        '<br>所需证据 ' + title('', 'evidence_required') + '：' + list('evidence_required', draft.evidence_required) + '</p>' +
        '<h3>建议的依据</h3>' + (draft.source === 'course_design' ? '<p>模块：' + escape(basis.module) +
          '<br>教学策略：' + title(basis.strategy, 'strategy') + '</p><ul>' + basis.objectives.map(text => '<li>' + escape(text) + '</li>').join('') +
          basis.probes.map(item => '<li>探针 ' + title(item.probe_type, item.id) + '；评价依据：' + escape(item.evidence) + '</li>').join('') + '</ul>' :
          '<p>课程目标：' + escape(basis.goal) + '<br>场景：' + escape(basis.sceneText) + '</p>') +
        '<p>绑定 ' + title('', 'design_binding_id') + '：' + escape(draft.snapshot.design_binding_id || '无') +
        '<br>设计版本 ' + title('', 'design_id') + '：' + escape(draft.snapshot.design_id || '无') +
        '<br>策略映射表版本（建议值） ' + title('', 'mapping_version') + '：' + escape(draft.snapshot.mapping_version) + '</p>' +
        '<p>确认应用只填入表单，保存或发布后才生效。</p><button id="apply-suggestion" type="button">确认应用到表单</button>';
      $('apply-suggestion').addEventListener('click', function () {
        if (syncSuggestionModule()) renderSuggestionInputs();
        if (!editor.suggestionIsCurrent(draft, suggestionContext())) {
          alertMessage('建议已过期，请重新生成');
          return;
        }
        fields.get('scene').value = draft.scene;
        fields.get('icap_target').value = draft.icap_target;
        form.querySelectorAll('input[name="evidence_required"]').forEach(element => {
          element.checked = draft.evidence_required.includes(element.value);
        });
        refresh();
        $('task-message').textContent = '建议已填入表单；请核对后保存或发布。';
      });
    }
    $('generate-suggestion').addEventListener('click', function () {
      read();
      if (syncSuggestionModule()) renderSuggestionInputs();
      const context = suggestionContext();
      const result = editor.suggestTaskCard(context);
      if (!result.ok) { alertMessage(result.message); return; }
      suggestion = result;
      clearErrors();
      renderSuggestion();
    });
    function options(values, selected) {
      return Object.entries(values).map(([value, label]) => '<option value="' + escape(value) + '"' +
        (String(selected) === value ? ' selected' : '') + '>' + escape(label + '（' + value + '）') + '</option>').join('');
    }
    function field(root, key, text, control) {
      const wrapper = document.createElement('div');
      wrapper.className = 'teacher-field';
      wrapper.innerHTML = '<label for="field-' + escape(key) + '">' + title(text, key) + '</label>' + control;
      root.appendChild(wrapper);
      fields.set(key, wrapper.querySelector('input, select, textarea'));
    }
    function select(root, key, text, values, selected) {
      field(root, key, text, '<select id="field-' + escape(key) + '">' + options(values, selected) + '</select>');
    }
    function input(root, key, text, type, value, required) {
      field(root, key, text, '<input id="field-' + escape(key) + '" type="' + type + '" value="' +
        escape(value) + '"' + (required ? ' required' : '') + '>');
    }
    function textarea(root, key, text, value, required) {
      field(root, key, text, '<textarea id="field-' + escape(key) + '"' + (required ? ' required' : '') + '>' +
        escape(value) + '</textarea>');
    }
    function checks(key, text) {
      const group = document.createElement('fieldset');
      group.innerHTML = '<legend>' + title(text, key) + '</legend>' + Object.entries(labels[key]).map(([value, label]) =>
        '<label class="teacher-check"><input type="checkbox" name="' + key + '" value="' + value + '"' +
        ((task[key] || []).includes(value) ? ' checked' : '') + '>' + title(label, value) + '</label>').join('');
      $('delivery-fields').appendChild(group);
    }
    function localTime(value) {
      if (!value) return '';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    }
    input($('task-fields'), 'title', '标题', 'text', task.title, true);
    textarea($('task-fields'), 'description', '说明', task.description || '');
    ['task_kind', 'scene', 'icap_target'].forEach((key, i) =>
      select($('task-fields'), key, ['任务类型', '学习场景', 'ICAP 目标'][i], labels[key], task[key]));
    textarea($('task-fields'), 'observable_output', '可观察产出', task.observable_output || '', true);
    select($('policy-fields'), 'ai_boundary', 'AI 边界等级', Object.fromEntries(
      FLC.boundary.LEVELS.map(level => [level, FLC.boundary.RULES[level].label])), task.ai_boundary);
    select($('policy-fields'), 'companion_mode', '学伴模式', {}, task.companion_mode);
    function modes(reset) {
      const level = fields.get('ai_boundary').value;
      const selected = reset ? editor.defaultMode(level) : task.companion_mode;
      fields.get('companion_mode').innerHTML = options(Object.fromEntries(editor.allowedModes(level)
        .map(mode => [mode, labels.companion_mode[mode]])), selected);
    }
    modes(false);
    field($('policy-fields'), 'attempt_first', '先提交有效尝试', '<input id="field-attempt_first" type="checkbox"' +
      (task.attempt_first ? ' checked' : '') + '>');
    checks('evidence_required', '所需证据');
    checks('resource_formats', '资源形式');
    checks('alt_submission_formats', '替代提交形式');
    select($('delivery-fields'), 'difficulty_tiers', '难度层数', { 1: '一层', 2: '两层', 3: '三层' }, task.difficulty_tiers || 1);
    input($('delivery-fields'), 'open_at', '开放时间', 'datetime-local', localTime(task.open_at));
    input($('delivery-fields'), 'due_at', '截止时间', 'datetime-local', localTime(task.due_at));
    ['open_at', 'due_at'].forEach(key => { fields.get(key).step = '1'; });

    function renderProblems() {
      for (const key of fields.keys()) if (key.startsWith('problems.')) fields.delete(key);
      $('problem-fields').replaceChildren();
      task.problems.forEach((problem, index) => {
        const group = document.createElement('fieldset');
        group.innerHTML = '<legend>题目 ' + escape(problem.seq) + ' <small class="flc-code">' + escape(problem.id) + '</small></legend>';
        const prefix = 'problems.' + index + '.';
        select(group, prefix + 'problem_type', '题型', labels.problem_type, problem.problem_type);
        textarea(group, prefix + 'stem', '题干', problem.stem, true);
        group.insertAdjacentHTML('beforeend', '<div class="teacher-fields"><p>参考答案 <small class="flc-code">answer_key</small><br>加密存储，仅护栏引擎使用</p>' +
          '<p>答案模式 <small class="flc-code">final_answer_patterns</small><br>加密存储，仅护栏引擎使用</p></div>');
        field(group, prefix + 'answer_key_provided', '已提供参考答案和答案模式',
          '<input id="field-' + prefix + 'answer_key_provided" type="checkbox"' + (problem.answer_key_provided ? ' checked' : '') + '>');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'flc-secondary';
        remove.textContent = '删除题目 ' + problem.seq;
        remove.addEventListener('click', function () {
          read();
          task.problems.splice(index, 1);
          clearErrors();
          renderProblems();
          refresh();
          $('add-problem').focus();
        });
        group.appendChild(remove);
        $('problem-fields').appendChild(group);
      });
    }
    renderProblems();
    fields.set('reason', $('change-reason'));
    function read() {
      for (const [key, element] of fields) {
        if (key === 'reason') continue;
        const value = element.type === 'checkbox' ? element.checked : element.value;
        if (key.startsWith('problems.')) {
          const parts = key.split('.');
          const problem = task.problems[Number(parts[1])];
          if (parts[2] !== 'answer_key_provided' || value || problem.answer_key_provided !== undefined) {
            problem[parts[2]] = value;
          }
        } else if (key === 'open_at' || key === 'due_at') {
          task[key] = value ? new Date(value).toISOString() : null;
        } else task[key] = key === 'difficulty_tiers' ? Number(value) : value;
      }
      ['evidence_required', 'resource_formats', 'alt_submission_formats'].forEach(key => {
        task[key] = Array.from(form.querySelectorAll('input[name="' + key + '"]:checked'), element => element.value);
      });
      task.problem_seq = maxSeq;
      return task;
    }
    function values(key) {
      return (task[key] || []).map(value => labels[key][value] || value).join('、') || '未指定';
    }
    function refresh() {
      read();
      const ceiling = editor.boundaryCeiling(task, data.floorRules, offering);
      $('suggestion-boundary').innerHTML = '边界等级由教师设定。禁止清单与任务设计卡规则给出的上限：' +
        title(FLC.boundary.RULES[ceiling].label, ceiling) + '（规则，非 AI 建议）。';
      const prev = tasks.get(task.id);
      $('reason-field').hidden = !(prev && prev.status === 'published' && prev.ai_boundary !== task.ai_boundary);
      $('close-task').disabled = !prev || prev.status === 'closed';
      $('task-context').textContent = offering.name + '（' + offering.id + '） · ' +
        labels.status[task.status] + '（' + task.status + '） · 策略版本 ' + task.policy_version;
      $('task-preview').innerHTML = '<article class="teacher-task-card"><h3>' + escape(task.title || '未命名任务') + '</h3>' +
        FLC.boundary.badgeHtml(task.ai_boundary, { taskId: task.id }) +
        '<p>' + escape(task.description) + '</p><p>类型：' + escape(labels.task_kind[task.task_kind]) +
        ' · 场景：' + escape(labels.scene[task.scene]) + ' · ICAP：' + escape(labels.icap_target[task.icap_target]) + '</p>' +
        '<p>可观察产出：' + escape(task.observable_output || '待填写') + '</p><p>学伴：' + escape(labels.companion_mode[task.companion_mode]) +
        '；' + (task.attempt_first ? '先提交有效尝试' : '不要求先尝试') + '</p>' +
        '<p>所需证据：' + escape(values('evidence_required')) + '<br>资源形式：' + escape(values('resource_formats')) +
        '<br>提交形式：' + escape(values('alt_submission_formats')) + '<br>难度层数：' + escape(task.difficulty_tiers) + '</p>' +
        '<p>开放：' + escape(task.open_at ? new Date(task.open_at).toLocaleString('zh-CN') : '未设置') +
        '<br>截止：' + escape(task.due_at ? new Date(task.due_at).toLocaleString('zh-CN') : '未设置') + '</p>' +
        task.problems.map(problem => '<section><h4>题目 ' + escape(problem.seq) + ' · ' + escape(labels.problem_type[problem.problem_type]) +
          '</h4><p>' + escape(problem.stem || '待填写题干') + '</p></section>').join('') + '</article>';
    }
    FLC.boundary.bind($('task-preview'));
    function clearErrors() {
      $('task-alert').hidden = true;
      form.querySelectorAll('.teacher-error').forEach(element => element.remove());
      for (const element of fields.values()) {
        element.removeAttribute('aria-invalid');
        element.removeAttribute('aria-describedby');
      }
      $('change-reason').setAttribute('aria-describedby', 'reason-help');
      fields.get('due_at').setCustomValidity('');
    }
    function failure(result) {
      if (result.message) {
        $('task-alert').innerHTML = escape(result.message) + ' <small class="flc-code">' + escape(result.code) + '</small>';
        $('task-alert').hidden = false;
        $('task-alert').focus();
        return;
      }
      alertMessage(result.code + '：' + (result.code === 'TASK_REASON_REQUIRED' ? '请填写变更原因。' : '请修正以下违反项。'));
      const violations = result.violations || [{ field: 'reason', rule_id: result.code, reason: '已发布任务修改等级必须填写变更原因。' }];
      violations.forEach((violation, index) => {
        const element = fields.get(violation.field) || fields.get('ai_boundary');
        const error = document.createElement('p');
        error.id = 'task-error-' + index;
        error.className = 'teacher-error';
        error.textContent = violation.rule_id + '：' + violation.reason;
        element.parentElement.appendChild(error);
        element.setAttribute('aria-invalid', 'true');
        element.setAttribute('aria-describedby', ((element.getAttribute('aria-describedby') || '') + ' ' + error.id).trim());
      });
    }
    function persist(publish) {
      clearErrors();
      $('task-message').textContent = '';
      read();
      if (task.open_at && task.due_at && task.open_at >= task.due_at) {
        fields.get('due_at').setCustomValidity('截止时间必须晚于开放时间。');
      }
      if (!form.reportValidity()) return;
      const prev = tasks.get(task.id);
      if (prev) task.status = prev.status;
      const reason = $('change-reason').value.trim();
      const opts = { reason, offering, floorRules: data.floorRules, now: FLC.time.now(), design: designContext(task) };
      const result = publish ? editor.publish(prev, task, opts) : editor.save(prev, task, opts);
      if (!result.ok) { failure(result); return; }
      tasks.upsert(result.task);
      if (prev && result.task.policy_version > prev.policy_version) {
        FLC.audit.log({ actor_id: account.id, action: 'task.policy.changed', target: task.id, note: reason || '任务策略更新' });
      }
      task = clone(result.task);
      $('change-reason').value = '';
      const url = new URL(window.location.href);
      url.searchParams.set('id', task.id);
      url.searchParams.delete('offering');
      window.history.replaceState(null, '', url.href);
      renderDesign();
      refresh();
      $('task-message').textContent = (publish ? '已发布。' : '已保存。') + (result.notifyStudents ? '将通知学生。' : '') +
        (publish && (!prev || prev.status === 'draft') && currentBinding() && !task.course_probe_id ? '本班已有课程设计，建议关联探针。' : '');
    }
    form.addEventListener('submit', function (event) { event.preventDefault(); persist(false); });
    $('publish-task').addEventListener('click', () => persist(true));
    $('close-task').addEventListener('click', function () {
      const prev = tasks.get(task.id);
      if (!prev) return;
      const result = editor.close(prev, { offering, floorRules: data.floorRules,
        now: FLC.time.now(), design: designContext(prev) });
      if (!result.ok) { failure(result); return; }
      tasks.upsert(result.task);
      task = clone(result.task);
      clearErrors();
      for (const [key, element] of fields) {
        if (key === 'reason' || key.startsWith('problems.')) continue;
        if (element.type === 'checkbox') element.checked = !!task[key];
        else element.value = key === 'open_at' || key === 'due_at' ? localTime(task[key]) : (task[key] || '');
      }
      modes(false);
      ['evidence_required', 'resource_formats', 'alt_submission_formats'].forEach(key => {
        form.querySelectorAll('input[name="' + key + '"]').forEach(element => {
          element.checked = (task[key] || []).includes(element.value);
        });
      });
      $('change-reason').value = '';
      renderProblems();
      refresh();
      renderDesign();
      $('task-message').textContent = '任务已关闭。';
    });
    $('add-problem').addEventListener('click', function () {
      read();
      const problemId = editor.nextProblemId({ id: task.id, problems: [{ seq: maxSeq }] });
      maxSeq += 1;
      task.problems.push({ id: problemId, seq: maxSeq, problem_type: 'design', stem: '', answer_key_provided: false });
      clearErrors();
      renderProblems();
      refresh();
      fields.get('problems.' + (task.problems.length - 1) + '.stem').focus();
    });
    fields.get('ai_boundary').addEventListener('change', function () { modes(true); });
    form.addEventListener('input', function () {
      fields.get('due_at').setCustomValidity('');
      refresh();
    });
    form.addEventListener('change', refresh);
    $('editor-layout').hidden = false;
    renderDesign();
    window.addEventListener('pageshow', renderDesign);
    window.addEventListener('storage', renderDesign);
    refresh();
  });
})(window.FLC);
