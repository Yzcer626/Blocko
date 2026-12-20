import { CalendarEventSchema, generateUUID, type CalendarEvent } from '@blocko/core';
import { buildCoursePlan, COURSE_SETTINGS_KEY, readTeachingSettings, validateTeachingSettings, type CourseRequest, type Period, type TeachingSettings } from './course-plan';
import { courseRequest } from './course-request';

const weekdays = ['周一','周二','周三','周四','周五','周六','周日'];
const numberInput = (name: string, label: string) =>
  `<label class="form-group">${label}<input class="form-input" type="number" min="1" step="1" name="${name}"></label>`;
const periodRow = `${numberInput('periodNumber','节次')}
  <label class="form-group">开始时间<input class="form-input" type="time" name="start"></label>
  <label class="form-group">结束时间<input class="form-input" type="time" name="end"></label>
  <button type="button" class="btn btn-ghost" data-remove>移除</button>`;

export function createCourseDialog(options: {
  timezone: string;
  save: (event: CalendarEvent) => Promise<void>;
  onSaved: (event: CalendarEvent) => void;
}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'blocko-modal course-dialog';
  dialog.setAttribute('aria-labelledby', 'course-heading');
  dialog.innerHTML = `
    <header class="modal-header"><h3 id="course-heading">课程排课</h3>
      <button type="button" data-close class="modal-close-btn" aria-label="关闭课程排课">×</button></header>
    <form class="modal-form" novalidate>
      <section data-panel="settings">
        <p>从第 1 周起始日期算起，每 7 天为一教学周。节次时间由你填写，保存在本机。</p>
        <label class="form-group">第 1 周起始日期<input class="form-input" type="date" name="firstDay"></label>
        <div data-periods></div>
        <button type="button" data-add class="btn btn-ghost">添加节次</button>
      </section>
      <section data-panel="course">
        <button type="button" data-settings class="btn btn-ghost">学期与节次</button>
        <p data-summary></p>
        <label class="form-group">课程名<input class="form-input" type="text" name="courseName" maxlength="100"></label>
        <div class="course-pair">
          <label class="form-group">上课星期<select class="form-select" name="weekday">
            <option value="">请选择</option>${weekdays.map((d,i)=>`<option value="${i+1}">${d}</option>`).join('')}</select></label>
          <label class="form-group">上课周次<select class="form-select" name="frequency">
            <option value="">请选择</option><option value="all" selected>每周</option><option value="odd">单周</option><option value="even">双周</option></select></label>
        </div>
        <div class="course-pair">${numberInput('firstWeek','开始教学周')}${numberInput('lastWeek','结束教学周')}</div>
        <div class="course-pair">${numberInput('firstPeriod','开始节次')}${numberInput('lastPeriod','结束节次')}</div>
      </section>
      <section data-panel="preview">
        <h4 data-title></h4>
        <p data-description></p>
        <dl><dt>首场</dt><dd data-first></dd><dt>末场</dt><dd data-last></dd><dt>场数</dt><dd data-count></dd></dl>
      </section>
      <p class="event-field-error" data-error role="alert"></p>
    </form>
    <footer class="modal-actions"><button type="button" data-close class="btn btn-ghost">取消</button>
      <button type="button" data-back class="btn btn-ghost">返回修改</button>
      <button type="submit" form="course-planner-form" class="btn btn-primary" data-submit></button></footer>`;
  document.body.append(dialog);
  const find = (selector: string) => dialog.querySelector<HTMLElement>(selector)!;
  const form = dialog.querySelector('form')!;
  form.id = 'course-planner-form';
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const periods = find('[data-periods]');
  const submit = dialog.querySelector<HTMLButtonElement>('[data-submit]')!;
  let panel: 'settings' | 'course' | 'preview' = 'course';
  let settings: TeachingSettings | null = null;
  let pending: CalendarEvent | null = null;
  let saving = false;

  function show(next: typeof panel) {
    panel = next;
    for (const section of dialog.querySelectorAll<HTMLElement>('[data-panel]')) section.hidden = section.dataset.panel !== next;
    find('#course-heading').textContent = { settings:'学期与节次', course:'课程排课', preview:'课程预览' }[next];
    submit.textContent = { settings:'保存学期与节次', course:'预览课程', preview:'确认添加课程' }[next];
    find('[data-back]').hidden = next !== 'preview' && !(next === 'settings' && settings);
    find('[data-back]').textContent = next === 'settings' ? '返回课程' : '返回修改';
    find('[data-error]').textContent = '';
    form.scrollTop = 0;
    if (next === 'settings') field('firstDay').focus();
    if (next === 'course') field('courseName').focus();
    if (next === 'preview') submit.focus();
  }

  function addPeriod(period?: Period) {
    const row = document.createElement('div');
    row.className = 'course-period';
    row.innerHTML = periodRow;
    const numbers = [...periods.querySelectorAll<HTMLInputElement>('[name=periodNumber]')].map(x => Number(x.value) || 0);
    row.querySelector<HTMLInputElement>('[name=periodNumber]')!.value = String(period?.number ?? Math.max(0,...numbers) + 1);
    row.querySelector<HTMLInputElement>('[name=start]')!.value = period?.start ?? '';
    row.querySelector<HTMLInputElement>('[name=end]')!.value = period?.end ?? '';
    row.querySelector('button')!.onclick = () => row.remove();
    periods.append(row);
  }

  function openSettings() {
    field('firstDay').value = settings?.firstDay ?? '';
    periods.replaceChildren();
    if (settings) settings.periods.forEach(addPeriod);
    else addPeriod();
    show('settings');
  }
  function updateSummary() {
    find('[data-summary]').textContent = settings ? `第 1 周始于 ${settings.firstDay} · 已设置第 ${settings.periods.map(p=>p.number).join('、')} 节` : '';
  }
  function open(text?: string) {
    if (dialog.open) return;
    form.reset();
    pending = null;
    settings = readTeachingSettings();
    const seed = text && courseRequest(text);
    if (seed) {
      field('frequency').value = '';
      for (const [key, value] of Object.entries(seed)) field(key === 'title' ? 'courseName' : key).value = String(value);
    }
    dialog.showModal();
    updateSummary();
    if (settings) show('course');
    else openSettings();
  }

  function saveSettings() {
    const configured = [...periods.children].map(row => ({
      number: Number(row.querySelector<HTMLInputElement>('[name=periodNumber]')!.value),
      start: row.querySelector<HTMLInputElement>('[name=start]')!.value,
      end: row.querySelector<HTMLInputElement>('[name=end]')!.value
    })).sort((a,b)=>a.number-b.number);
    const next = { firstDay: field('firstDay').value, periods: configured };
    validateTeachingSettings(next);
    try { localStorage.setItem(COURSE_SETTINGS_KEY, JSON.stringify(next)); }
    catch { throw new Error('本机未能保存学期与节次，请检查本地存储并重试。'); }
    settings = next;
    updateSummary();
    show('course');
  }

  function preview() {
    if (!settings) return openSettings();
    const course: CourseRequest = {
      title: field('courseName').value, weekday: Number(field('weekday').value),
      firstWeek: Number(field('firstWeek').value), lastWeek: Number(field('lastWeek').value),
      frequency: field('frequency').value as CourseRequest['frequency'],
      firstPeriod: Number(field('firstPeriod').value), lastPeriod: Number(field('lastPeriod').value)
    };
    const p = buildCoursePlan(settings, course, options.timezone);
    const now = Date.now();
    pending = CalendarEventSchema.parse({ id: generateUUID(), title: p.title,
      start_timestamp: p.start_timestamp, end_timestamp: p.end_timestamp, rrule: p.rrule,
      category_id: 'study', created_at: now, updated_at: now });
    find('[data-title]').textContent = p.title;
    find('[data-description]').textContent = `第 ${course.firstWeek}–${course.lastWeek} 周 · ${{all:'每周',odd:'单周',even:'双周'}[course.frequency]} · ${weekdays[course.weekday-1]} · 第 ${course.firstPeriod}–${course.lastPeriod} 节`;
    find('[data-first]').textContent = `${p.firstDate}　${p.start}–${p.end}`;
    find('[data-last]').textContent = `${p.lastDate}　${p.start}–${p.end}`;
    find('[data-count]').textContent = `${p.count} 场`;
    show('preview');
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (saving) return;
    try {
      if (panel === 'settings') return saveSettings();
      if (panel === 'course') return preview();
      if (!pending) return;
      saving = true;
      submit.disabled = true;
      await options.save(pending);
      dialog.close();
      options.onSaved(pending);
    } catch (err) {
      find('[data-error]').textContent = saving ? '课程保存失败，请重试。' : err instanceof Error ? err.message : '请检查输入。';
    } finally { saving = false; submit.disabled = false; }
  });
  dialog.querySelectorAll<HTMLElement>('[data-close]').forEach(b => b.onclick = () => { if (!saving) dialog.close(); });
  dialog.addEventListener('cancel', e => { if (saving) e.preventDefault(); });
  dialog.addEventListener('keydown', e => { if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) e.stopPropagation(); });
  find('[data-settings]').onclick = openSettings;
  find('[data-add]').onclick = () => addPeriod();
  find('[data-back]').onclick = () => { if (!saving) show('course'); };
  return { open, isOpen: () => dialog.open };
}
