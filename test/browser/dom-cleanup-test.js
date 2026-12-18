// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import React, {useEffect} from 'react';
import {render} from '@testing-library/react';
import {mount} from 'enzyme';

const unmounted = [];

function Tracked({name}) {
  useEffect(() => () => unmounted.push(name), [name]);
  return <div>{name}</div>;
}

test('DOM cleanup -> a test leaves components mounted', t => {
  render(<Tracked name="testing-library" />);
  mount(<Tracked name="enzyme-shim" />);
  t.equal(document.body.textContent, 'testing-libraryenzyme-shim', 'both components render');
  t.end();
});

test('DOM cleanup -> the next test starts with an empty, unmounted DOM', t => {
  t.equal(document.body.childElementCount, 0, 'previous test left nothing in document.body');
  t.deepEqual(
    [...unmounted].sort(),
    ['enzyme-shim', 'testing-library'],
    'previous components were unmounted, not just detached'
  );
  t.end();
});
