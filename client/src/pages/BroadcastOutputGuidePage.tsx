import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Copy, ExternalLink, Monitor, ShieldCheck, Wifi } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';

const MODES = [
  ['Full scoreboard', 'Scoreboard plus the active broadcast graphic (line-ups, stats, cues).', 'Use as the complete program layer.'],
  ['Overlay graphics', 'Active broadcast graphics only: lower thirds, line-ups, substitution and officials cues.', 'Composite over camera; no scoreboard.'],
  ['Clean transparent', 'Scoreboard only on a transparent background.', 'Composite a clean scorebug over video.'],
  ['Preview', 'Same composition as Full with a checkerboard backdrop and a PREVIEW badge.', 'Inspect safely; it is read-only and never changes the program.'],
];

const Troubles = [
  ['The source is blank', 'Confirm the match is on air or has a live/registered state, then open the output with ?debug=1 in a normal browser. The debug strip shows connection, scene, revision and the last error.'],
  ['It worked, then stopped updating', 'Check the browser-source network access. The page reconnects automatically and restores the latest server snapshot; no manual reload is needed. Reopening the source also recovers.'],
  ['Wrong match is showing', 'Each token is permanently bound to one match. Create a new output for the correct match instead of editing the old token.'],
  ['Transparency looks black or white', 'The page itself is transparent by default. If the production software shows a solid colour, disable any custom CSS/background on the browser source and make sure the source is not inside an opaque scene item or colour layer.'],
  ['Link stopped working', 'A revoked or regenerated token is invalid immediately. Ask the operator for the current URL in Broadcast Outputs.'],
  ['Scaling looks stretched', 'Keep the browser source at 1920×1080 and scale the source uniformly. Do not force width and height independently.'],
];

export const BroadcastOutputGuidePage: React.FC = () => (
  <div className="min-h-screen bg-background text-fg p-4 md:p-8">
    <div className="max-w-5xl mx-auto">
      <PageHeader
        eyebrow="Broadcast"
        title="Browser Output Setup"
        description="Use one QWESIE TV output URL in any production tool that supports a browser or web input. The graphics are rendered by QWESIE TV; the production software only displays the page."
        actions={(
          <div className="flex flex-wrap gap-2">
            <Link to="/live?tab=outputs"><Button variant="primary"><Monitor className="w-4 h-4" />Broadcast Outputs</Button></Link>
            <Link to="/"><Button variant="outline"><ArrowLeft className="w-4 h-4" />Back to console</Button></Link>
          </div>
        )}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <Card>
          <CardHeader><CardTitle>1. Create an output</CardTitle></CardHeader>
          <p className="text-sm text-fg-muted">Open <span className="font-semibold text-fg">Broadcast Outputs</span> for the match, choose a mode and give it a name. Each output is bound to that one match.</p>
        </Card>
        <Card>
          <CardHeader><CardTitle>2. Copy the URL</CardTitle></CardHeader>
          <p className="text-sm text-fg-muted">Use <span className="font-semibold text-fg">Copy output URL</span>. The token is unique and can be regenerated or revoked at any time.</p>
        </Card>
        <Card>
          <CardHeader><CardTitle>3. Add it as a source</CardTitle></CardHeader>
          <p className="text-sm text-fg-muted">Add the URL as a Browser Source in OBS, a Web Browser input in vMix, or the equivalent browser-source input in another tool.</p>
        </Card>
      </div>

      <Card className="mb-4">
        <CardHeader><CardTitle>Output modes</CardTitle></CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-fg-muted border-b border-border">
                <th className="py-2 pr-3 font-semibold">Mode</th>
                <th className="py-2 pr-3 font-semibold">Shows</th>
                <th className="py-2 font-semibold">Typical use</th>
              </tr>
            </thead>
            <tbody>
              {MODES.map(([name, shows, use]) => (
                <tr key={name} className="border-b border-border last:border-0 align-top">
                  <td className="py-2 pr-3 font-semibold whitespace-nowrap">{name}</td>
                  <td className="py-2 pr-3 text-fg-muted">{shows}</td>
                  <td className="py-2 text-fg-muted">{use}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <Card>
          <CardHeader><CardTitle>OBS Studio</CardTitle></CardHeader>
          <ol className="list-decimal pl-5 space-y-2 text-sm text-fg-muted">
            <li>In the scene you will broadcast, click <span className="text-fg font-semibold">Sources → + → Browser</span>.</li>
            <li>Paste the copied output URL.</li>
            <li>Set <span className="text-fg font-semibold">Width 1920</span> and <span className="text-fg font-semibold">Height 1080</span>.</li>
            <li>Set FPS to 30 or 60 to match your production.</li>
            <li>Turn <span className="text-fg font-semibold">Shutdown source when not visible</span> off and <span className="text-fg font-semibold">Refresh browser when scene becomes active</span> off. The output updates itself.</li>
            <li>Leave Custom CSS blank. Position at 0,0 and scale uniformly; use <span className="text-fg font-semibold">Fit to screen</span> or a uniform transform.</li>
            <li>The background is transparent by default. If you see a solid colour, remove any custom CSS/background and keep the source above the video layer.</li>
          </ol>
        </Card>

        <Card>
          <CardHeader><CardTitle>vMix</CardTitle></CardHeader>
          <ol className="list-decimal pl-5 space-y-2 text-sm text-fg-muted">
            <li>Click <span className="text-fg font-semibold">Add Input → Web Browser</span> (available in current vMix versions).</li>
            <li>Paste the copied output URL and set the input size to <span className="text-fg font-semibold">1920×1080</span>.</li>
            <li>Keep the input at its native size and scale it uniformly on the overlay layer.</li>
            <li>Position it full-frame over the video input. Browser inputs render the page alpha directly.</li>
            <li>Do not enable an opaque background or colour key on the browser input unless your vMix version requires it; the page already outputs transparency.</li>
            <li>If the browser input offers a refresh option, leave it manual. The page reconnects and resynchronises on its own.</li>
          </ol>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <Card>
          <CardHeader><CardTitle>Other production software</CardTitle></CardHeader>
          <p className="text-sm text-fg-muted mb-2">Use the tool&apos;s browser-source, web-input or HTML-source feature. The requirement is that it can display a live web page with transparency.</p>
          <ul className="list-disc pl-5 space-y-1 text-sm text-fg-muted">
            <li>Use the full output URL, including the token.</li>
            <li>Use a 1920×1080 canvas and uniform scaling.</li>
            <li>Allow the page to stay loaded so the real-time connection remains open.</li>
            <li>If the tool cannot render web pages, use a capture/NDI workflow instead; the URL alone is not a substitute for a supported input method.</li>
          </ul>
        </Card>

        <Card>
          <CardHeader><CardTitle>Dimensions, transparency and reconnection</CardTitle></CardHeader>
          <ul className="list-disc pl-5 space-y-1 text-sm text-fg-muted">
            <li><span className="text-fg font-semibold">Canvas:</span> 1920×1080, 16:9.</li>
            <li><span className="text-fg font-semibold">Background:</span> transparent by default. Add <code>?bg=checker</code> only for a local preview; never use it on air.</li>
            <li><span className="text-fg font-semibold">Live updates:</span> score, sets, teams, logos, line-ups, substitutions, timeouts, officials, status, cues and graphic visibility arrive over the existing real-time stream.</li>
            <li><span className="text-fg font-semibold">Recovery:</span> on reconnect the output requests the latest authoritative match and scene snapshot. Duplicate or stale patches are ignored by revision.</li>
          </ul>
        </Card>
      </div>

      <Card className="mb-4">
        <CardHeader><CardTitle>Troubleshooting</CardTitle></CardHeader>
        <div className="space-y-3">
          {Troubles.map(([title, body]) => (
            <div key={title}>
              <div className="text-sm font-semibold text-fg">{title}</div>
              <div className="text-sm text-fg-muted">{body}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader><CardTitle>Security and access</CardTitle></CardHeader>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm text-fg-muted">
          <div className="flex gap-2"><ShieldCheck className="w-4 h-4 shrink-0 text-fg" /><span>Tokens are long, random and revocable. Regenerating invalidates the old URL immediately.</span></div>
          <div className="flex gap-2"><Wifi className="w-4 h-4 shrink-0 text-fg" /><span>The output is read-only and limited to its own match. It cannot open other matches or change scores.</span></div>
          <div className="flex gap-2"><Copy className="w-4 h-4 shrink-0 text-fg" /><span>Copy the URL from the management panel. Do not publish it publicly or reuse it in unrelated productions.</span></div>
        </div>
        <div className="mt-3 text-xs text-fg-muted flex items-center gap-2">
          <ExternalLink className="w-3.5 h-3.5" />
          Verified in a standard browser. OBS Studio and vMix must be validated on the production machine because their browser engines and alpha handling can differ.
        </div>
      </Card>
    </div>
  </div>
);

export default BroadcastOutputGuidePage;
