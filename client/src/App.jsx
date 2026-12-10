import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Agentation } from 'agentation';
import { useTheme } from './lib/theme';
import Landing from './pages/Landing';
import Marketplace from './pages/Marketplace';
import Driver from './pages/Driver';
import Team from './pages/Team';
import { Privacy, Terms } from './pages/Legal';

export default function App() {
  const { theme, toggle } = useTheme();
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing theme={theme} onToggleTheme={toggle} />} />
        <Route path="/app" element={<Marketplace theme={theme} onToggleTheme={toggle} />} />
        <Route path="/driver" element={<Driver theme={theme} onToggleTheme={toggle} />} />
        <Route path="/team" element={<Team theme={theme} onToggleTheme={toggle} />} />
        <Route path="/privacy" element={<Privacy theme={theme} onToggleTheme={toggle} />} />
        <Route path="/terms" element={<Terms theme={theme} onToggleTheme={toggle} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {import.meta.env.DEV && <Agentation />}
    </BrowserRouter>
  );
}
