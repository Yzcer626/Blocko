import { PickerOption } from './types';

export interface CustomPickerOptions {
  pickerSheet: HTMLElement | null;
  pickerTitle: HTMLElement | null;
  pickerCloseBtn: HTMLButtonElement | null;
  pickerOptionsList: HTMLElement | null;
  blurActiveInput: () => void;
}

export function createCustomPickerController(deps: CustomPickerOptions) {
  const { pickerSheet, pickerTitle, pickerCloseBtn, pickerOptionsList, blurActiveInput } = deps;
  let isPickerBusy = false;

  function closeCustomPicker() {
    if (!pickerSheet || !pickerSheet.classList.contains('is-open')) return;
    isPickerBusy = true;
    pickerSheet.classList.remove('is-open');
    pickerSheet.classList.add('is-closing');
    setTimeout(() => {
      pickerSheet.style.display = 'none';
      pickerSheet.classList.remove('is-closing');
      isPickerBusy = false;
    }, 240);
  }

  function openCustomPicker(
    title: string,
    options: PickerOption[],
    currentValue: string | string[],
    onSelect: (val: string | string[]) => void,
    isMulti = false
  ) {
    if (isPickerBusy || !pickerSheet || !pickerOptionsList) return;
    blurActiveInput();

    if (pickerTitle) pickerTitle.textContent = title;
    const selectedSet = new Set<string>(
      Array.isArray(currentValue)
        ? currentValue
        : currentValue
          ? currentValue
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : ['-1']
    );
    if (selectedSet.size === 0) selectedSet.add('-1');

    function renderOptions() {
      if (!pickerOptionsList) return;
      pickerOptionsList.innerHTML = options
        .map((opt) => {
          const isSelected = selectedSet.has(opt.value);
          return `
          <button type="button" class="m-picker-option ${isSelected ? 'is-selected' : ''}" data-value="${opt.value}">
            <span class="m-picker-option-label">${opt.label}</span>
            ${
              isSelected
                ? '<svg class="m-picker-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>'
                : ''
            }
          </button>
        `;
        })
        .join('');

      const optionBtns = pickerOptionsList.querySelectorAll<HTMLButtonElement>('.m-picker-option');
      optionBtns.forEach((btn) => {
        btn.addEventListener('click', (e: Event) => {
          e.preventDefault();
          e.stopPropagation();
          const val = btn.getAttribute('data-value') ?? '';

          if (!isMulti) {
            onSelect(val);
            closeCustomPicker();
            return;
          }

          if (val === '-1') {
            selectedSet.clear();
            selectedSet.add('-1');
          } else {
            selectedSet.delete('-1');
            if (selectedSet.has(val)) {
              selectedSet.delete(val);
            } else {
              selectedSet.add(val);
            }
            if (selectedSet.size === 0) {
              selectedSet.add('-1');
            }
          }

          renderOptions();
          onSelect(Array.from(selectedSet));
        });
      });
    }

    renderOptions();

    pickerSheet.classList.remove('is-closing');
    pickerSheet.style.display = 'flex';
    requestAnimationFrame(() => {
      pickerSheet.classList.add('is-open');
    });
  }

  pickerCloseBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeCustomPicker();
  });

  pickerSheet?.addEventListener('click', (e) => {
    if (e.target === pickerSheet) {
      e.preventDefault();
      e.stopPropagation();
      closeCustomPicker();
    }
  });

  return {
    openCustomPicker,
    closeCustomPicker
  };
}
