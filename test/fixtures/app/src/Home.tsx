import { Sparkles } from 'lucide-react';

// The copy here is stock on purpose, so the scan has something to find.
export function Home() {
  return (
    <section className="bg-slate-900 rounded-xl bg-gradient-to-r" style={{ color: '#ef4444', borderRadius: 12, fontFamily: 'Inter' }}>
      <Sparkles />
      <h1>Unleash your potential — today</h1>
      <p>Plan the week.</p>
    </section>
  );
}
