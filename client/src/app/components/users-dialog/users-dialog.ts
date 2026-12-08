import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Users: add users and change passwords.
 *
 * Behaviour: engine/auth/user-session.ts
 * The engine finds this markup by element id once the page is on screen (see engine/boot.ts).
 */
@Component({
  selector: 'dialog[app-users-dialog]',
  templateUrl: './users-dialog.html',
  encapsulation: ViewEncapsulation.None,   // the engine renders parts of this markup itself, so styles must reach that HTML too
})
export class UsersDialog {}
