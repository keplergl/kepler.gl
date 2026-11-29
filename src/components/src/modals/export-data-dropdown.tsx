// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useRef, useState} from 'react';
import styled from 'styled-components';

import {ListItem} from '../common/item-selector/dropdown-list';

type ExportOption = {id: string; label: string; available: boolean};

const DropdownField = styled.div`
  position: relative;
  align-self: flex-start;
`;

const OptionList = styled.div`
  ${props => props.theme.dropdownListLT};
  background: ${props => props.theme.dropdownListBgdLT};
  position: absolute;
  top: 100%;
  width: 100%;
  z-index: ${props => props.theme.dropdownWrapperZ};

  button {
    display: block;
    width: 100%;
    border: 0;
    background: transparent;
    font: inherit;
    text-align: start;
  }
  .hover {
    outline: 2px solid ${props => props.theme.textColorLT};
    outline-offset: -2px;
  }
`;

const optionLabel = (option: ExportOption) => option.label;

export default function ExportDropdown({
  id,
  className,
  value,
  options,
  onValueChange
}: {
  id: string;
  className?: string;
  value?: string;
  options: ExportOption[];
  onValueChange: (value: string) => void;
}) {
  const selectRef = useRef<HTMLSelectElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const openOnMouseClick = useRef(false);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const expanded = highlighted !== null;
  const enabled = expanded ? options.filter(option => option.available) : [];
  const index = Math.max(
    0,
    enabled.findIndex(option => option.id === highlighted)
  );
  const active = enabled[index];
  const listId = `${id}-list`;
  const activeId = active ? `${listId}-${options.indexOf(active)}` : undefined;

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({block: 'nearest'});
  }, [activeId]);

  const openPicker = (select: HTMLSelectElement) => {
    if (!options.length) return;
    // On touch devices a hardware keyboard needs an on-page list even if
    // showPicker is exposed. A tap always uses the select's native activation.
    if (!navigator.maxTouchPoints && typeof select.showPicker === 'function') {
      try {
        select.showPicker();
        return;
      } catch (error) {
        if (!(error instanceof DOMException)) throw error;
      }
    }
    setHighlighted(select.value);
  };

  const confirm = (option?: ExportOption) => {
    if (option?.available && option.id !== selectRef.current?.value) onValueChange(option.id);
    setHighlighted(null);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLSelectElement>) => {
    if (!expanded) {
      if (event.key !== 'Enter') return;
      const select = event.currentTarget;
      if (globalThis.CSS?.supports?.('selector(:open)') && select.matches(':open')) return;
      event.preventDefault();
      if (!event.repeat) openPicker(select);
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        const next = index + (event.key === 'ArrowDown' ? 1 : -1);
        if (active) setHighlighted(enabled[Math.max(0, Math.min(next, enabled.length - 1))].id);
        break;
      }
      case 'Home':
      case 'End':
        if (active) setHighlighted(enabled[event.key === 'Home' ? 0 : enabled.length - 1].id);
        break;
      case 'Enter':
      case ' ':
        if (!event.repeat) confirm(active);
        break;
      case 'Escape':
        // Consume both events: the enclosing modal closes on Escape keyup.
        event.stopPropagation();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <DropdownField>
      <select
        ref={selectRef}
        id={id}
        className={className}
        value={value ?? ''}
        aria-expanded={expanded || undefined}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={activeId}
        onKeyDown={onKeyDown}
        onKeyUp={event => {
          if (expanded && event.key === 'Escape') {
            event.stopPropagation();
            setHighlighted(null);
          }
        }}
        onChange={event => {
          if (expanded) setHighlighted(event.currentTarget.value);
          else onValueChange(event.currentTarget.value);
        }}
        onPointerDown={event => {
          openOnMouseClick.current = event.pointerType === 'mouse' && event.button === 0;
          if (!openOnMouseClick.current) setHighlighted(null);
        }}
        onMouseDown={event => {
          // Touch taps can emit compatibility mouse events. Leave those uncanceled.
          if (openOnMouseClick.current) {
            event.preventDefault();
            event.currentTarget.focus();
          }
        }}
        onClick={event => {
          if (openOnMouseClick.current) {
            openOnMouseClick.current = false;
            event.preventDefault();
            if (expanded) setHighlighted(null);
            else openPicker(event.currentTarget);
          }
        }}
        onBlur={() => {
          openOnMouseClick.current = false;
          setHighlighted(null);
        }}
      >
        {options.map(option => (
          <option key={option.id} value={option.id} disabled={!option.available}>
            {option.label}
          </option>
        ))}
      </select>
      {expanded && (
        <OptionList
          id={listId}
          role="listbox"
          aria-labelledby={`${id}-label`}
          onMouseDown={event => event.preventDefault()}
        >
          {options.map((option, i) => (
            <button
              type="button"
              role="option"
              key={option.id}
              id={`${listId}-${i}`}
              ref={option === active ? activeRef : undefined}
              className={option === active ? 'list__item hover' : 'list__item'}
              aria-selected={option === active}
              aria-disabled={!option.available}
              tabIndex={-1}
              onClick={option.available ? () => confirm(option) : undefined}
            >
              <ListItem value={option} displayOption={optionLabel} disabled={!option.available} />
            </button>
          ))}
        </OptionList>
      )}
    </DropdownField>
  );
}
