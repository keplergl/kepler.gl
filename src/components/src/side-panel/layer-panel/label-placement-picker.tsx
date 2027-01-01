// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {ArrowUp, DrawPoint} from '../../common/icons';
import {Button} from '../../common/styled-components';

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 28px);
  gap: 2px;
  justify-self: end;
  button {
    height: 28px;
    padding: 0;
    background: ${props => props.theme.inputBgd};
    color: ${props => props.theme.textColor};
  }
  button:hover {
    background: ${props => props.theme.inputBgdHover};
  }
  button[aria-checked='true'] {
    color: ${props => props.theme.textColorHl};
    box-shadow: inset 0 0 0 2px ${props => props.theme.activeColor};
  }
  button svg {
    margin: 0;
  }
`;

const positions = [
  ['aboveLeft', -45],
  ['above', 0],
  ['aboveRight', 45],
  ['left', -90],
  ['center', 0],
  ['right', 90],
  ['belowLeft', -135],
  ['below', 180],
  ['belowRight', 135]
] as const;
const anchors = ['end', 'middle', 'start'];

export default function LabelPlacementPicker({
  anchor,
  alignment,
  aboveAlignment,
  labelledBy,
  onChange
}: {
  anchor: string;
  alignment: string;
  aboveAlignment: 'top' | 'bottom';
  labelledBy: string;
  onChange: (anchor: string, alignment: string) => void;
}) {
  const intl = useIntl();
  const alignments = [aboveAlignment, 'center', aboveAlignment === 'top' ? 'bottom' : 'top'];
  const col = anchors.indexOf(anchor);
  const row = alignments.indexOf(alignment);
  const selected = col < 0 || row < 0 ? -1 : row * 3 + col;
  const choose = (index: number) => onChange(anchors[index % 3], alignments[Math.floor(index / 3)]);

  return (
    <Grid role="radiogroup" aria-labelledby={labelledBy}>
      {positions.map(([name, angle], index) => {
        const title = intl.formatMessage({id: `panel.text.position.${name}`});
        return (
          <Button
            key={name}
            link
            type="button"
            role="radio"
            title={title}
            aria-label={title}
            aria-checked={selected === index}
            tabIndex={index === Math.max(0, selected) ? 0 : -1}
            onClick={() => choose(index)}
            onKeyDown={event => {
              const steps = {ArrowUp: -3, ArrowDown: 3, ArrowLeft: -1, ArrowRight: 1};
              const step = steps[event.key as keyof typeof steps];
              if (!step) return;
              event.preventDefault();
              const next = (index + step + positions.length) % positions.length;
              event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
              choose(next);
            }}
          >
            {name === 'center' ? (
              <DrawPoint height="16px" aria-hidden="true" />
            ) : (
              <ArrowUp
                height="14px"
                style={{fill: 'currentColor', transform: `rotate(${angle}deg)`}}
                aria-hidden="true"
              />
            )}
          </Button>
        );
      })}
    </Grid>
  );
}
