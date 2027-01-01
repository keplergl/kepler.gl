// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {lazy, useEffect} from 'react';
import {BrowserRouter, Routes, Route, useLocation, useNavigate} from 'react-router-dom';
import Home from './components/home';
import App from './components/app';
import Policy from './components/policy';
import LazyBoundary from '../../examples/demo-app/src/components/lazy-boundary';

const LazyDemo = lazy(() => import('./components/demo'));

const Demo = () => (
  <LazyBoundary message="The demo could not be loaded. Check your connection and reload the page.">
    <LazyDemo />
  </LazyBoundary>
);

/**
 * Handles legacy hash URLs (e.g. /#/demo/earthquakes) by redirecting
 * to the equivalent path-based URL (/demo/earthquakes).
 */
function LegacyHashRedirect() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (location.pathname === '/' && location.hash && location.hash.startsWith('#/demo')) {
      navigate(location.hash.substring(1), {replace: true});
    }
  }, [location, navigate]);

  return null;
}

// eslint-disable-next-line react/display-name
export default () => (
  <BrowserRouter>
    <LegacyHashRedirect />
    <Routes>
      <Route path="/" element={<App />}>
        <Route index element={<Home />} />
        <Route path="policy" element={<Policy />} />
        <Route path="demo" element={<Demo />} />
        <Route path="demo/:id" element={<Demo />} />
        <Route path="demo/map/:provider" element={<Demo />} />
        <Route path="auth" element={<Demo />} />
      </Route>
    </Routes>
  </BrowserRouter>
);
