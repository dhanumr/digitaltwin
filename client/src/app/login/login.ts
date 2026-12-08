import { Component, ElementRef, OnInit, ViewEncapsulation, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';

/** Sign-in page, and on first run the form that creates the admin account. Talks to the local VAI-TWIN server. */
@Component({
  selector: 'app-login',
  templateUrl: './login.html',
  styleUrl: './login.css',
  encapsulation: ViewEncapsulation.None,   // styles the page body, like the original sign-in page
})
export class Login implements OnInit {
  protected readonly setup = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    inject(Title).setTitle('Sign in · VAI-TWIN');
  }

  async ngOnInit(): Promise<void> {
    try {
      const st = await (await fetch('api/auth/state')).json();
      if (st.user) { location.replace('./'); return; }
      this.setup.set(!!st.setup);
    } catch {
      this.error.set('Cannot reach the VAI-TWIN server.');
    }
  }

  protected async submit(e: Event, user: string, pass: string, pass2: string): Promise<void> {
    e.preventDefault();
    this.error.set('');
    if (this.setup() && pass !== pass2) { this.error.set('The passwords do not match.'); return; }
    this.busy.set(true);
    try {
      const r = await fetch(this.setup() ? 'api/auth/setup' : 'api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: user.trim(), pass }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Sign-in failed');
      location.replace('./');
    } catch (ex) {
      this.error.set((ex as Error).message);
      const p = this.host.nativeElement.querySelector('#pass') as HTMLInputElement;
      p.value = ''; p.focus();
    } finally {
      this.busy.set(false);
    }
  }
}
