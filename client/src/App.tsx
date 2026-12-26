import React, { useEffect, useState } from 'react';
import { Sidebar, type NavTab } from './components/Sidebar';
import { OpsConsole } from './pages/OpsConsole';
import { WhatsAppChat } from './pages/WhatsAppChat';
import { EvalLab } from './pages/EvalLab';
import { BrandStudio } from './pages/BrandStudio';
import { ReliabilityLab } from './pages/ReliabilityLab';
import { api } from './api';
import type { Metrics } from './types';

export const App: React.FC = () => {
  const [tab, setTab] = useState<NavTab>('ops');
  const [chatConvId, setChatConvId] = useState<string | null>(null);
  const [humanQueueCount, setHumanQueueCount] = useState(0);
  const [chaosActive, setChaosActive] = useState(false);

  useEffect(() => {
    void api.getMetrics().then((m) => setHumanQueueCount(m.humanQueue)).catch(() => {});
    void api.getReliability().then((r) => setChaosActive(r.chaos.enabled)).catch(() => {});
  }, [tab]);

  const handleOpenChat = (convId: string) => {
    setChatConvId(convId);
    setTab('chat');
  };

  const handleMetrics = (m: Metrics) => {
    setHumanQueueCount(m.humanQueue);
  };

  return (
    <div className="h-screen flex overflow-hidden bg-slate-50">
      <Sidebar active={tab} onChange={setTab} humanQueueCount={humanQueueCount} chaosActive={chaosActive} />
      <main className="flex-1 min-w-0 overflow-y-auto">
        {tab === 'ops' && <OpsConsole onOpenChat={handleOpenChat} onMetricsUpdate={handleMetrics} />}
        {tab === 'chat' && <WhatsAppChat initialConversationId={chatConvId} />}
        {tab === 'eval' && <EvalLab />}
        {tab === 'brands' && <BrandStudio />}
        {tab === 'reliability' && <ReliabilityLab />}
      </main>
    </div>
  );
};
export default App;
