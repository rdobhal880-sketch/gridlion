import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy · GRIDLION',
  description: 'What GRIDLION saves, where, and for how long.',
  alternates: { canonical: '/privacy' },
  openGraph: { title: 'Privacy · GRIDLION', url: '/privacy' },
};

// Keep this in step with the code: src/server/{store,rooms,leagues,stats,pass,http}.ts and src/lib/client/*.
const SECTIONS: { title: string; body: string[] }[] = [
  { title: 'The short version', body: ['There are no accounts, no adverts and no tracking cookies. You don’t give us your email address or your real name. Most of what the game remembers stays on your own device.'] },
  { title: 'Saved on your device', body: ['Your results, streaks, garage, settings, league codes and a random player ID are kept in your browser’s storage. Clearing your browser data deletes them. A save file you make in Settings holds the same things, so keep it to yourself.'] },
  { title: 'Sent to our server', body: [
    'Your answers are sent to the server to be checked. When you finish a daily race, your score and random player ID are used to work out how you did against other players.',
    'Head to head rooms keep the name you typed, your driver and your answers. A room is deleted 6 hours after it was last used. In public rooms you’re shown under your driver’s name, not the one you typed.',
    'Friends leagues keep the name you typed and your daily scores, which the other members can see. Scores are deleted after 60 days. A league is deleted when its last member leaves, or about 13 months after anyone last used it.',
    'If you use an access code, we keep your random player ID and when your week started, for about 13 months.',
  ] },
  { title: 'Who runs the servers', body: ['The site is hosted by Vercel. Like any web host, Vercel receives your IP address when you visit. The game also uses it for a few minutes to stop people sending too many requests. Rooms, leagues and scores are kept in a database run by Upstash.'] },
  { title: 'Names', body: ['Use a nickname, not your full name, especially if you’re under 18.'] },
];

export default function Privacy() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <a href="/" className="text-2xl font-black italic">GRIDLION</a>
      <h1 className="mt-6 text-4xl font-black italic">Privacy</h1>
      <p className="mt-1 text-mute">Last updated 26 December 2026</p>
      {SECTIONS.map((s) => (
        <section key={s.title} className="mt-7">
          <h2 className="text-xl font-bold">{s.title}</h2>
          {s.body.map((b) => <p key={b} className="mt-2 text-lg leading-relaxed text-ink/90">{b}</p>)}
        </section>
      ))}
      <section className="mt-7">
        <h2 className="text-xl font-bold">Questions</h2>
        <p className="mt-2 text-lg leading-relaxed text-ink/90">Ask on the <a className="underline" href="https://github.com/rdobhal880-sketch/gridlion/issues">project’s GitHub page</a>. What you write there is public.</p>
      </section>
      <a href="/" className="btn btn-primary mt-9 inline-flex">Back to the game</a>
    </main>
  );
}
