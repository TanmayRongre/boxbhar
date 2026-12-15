import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Agentation } from 'agentation';
import Landing from './pages/Landing';
import Marketplace from './pages/Marketplace';
import Driver from './pages/Driver';
import Team from './pages/Team';
import Track from './pages/Track';
import { Privacy, Terms } from './pages/Legal';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app" element={<Marketplace />} />
        <Route path="/driver" element={<Driver />} />
        <Route path="/team" element={<Team />} />
        <Route path="/track/:id" element={<Track />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {import.meta.env.DEV && <Agentation />}
    </BrowserRouter>
  );
}
