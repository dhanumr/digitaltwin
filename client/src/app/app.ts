import { Component } from '@angular/core';
import { Login } from './login/login';
import { TwinPage } from './twin-page/twin-page';

/**
 * Root: the local server sends every page to this app. /login shows the sign-in page,
 * anything else shows the twin (the server already redirects signed-out visitors to /login).
 */
@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  imports: [Login, TwinPage],
})
export class App {
  protected readonly isLogin = /\/login(\.html)?$/.test(location.pathname);
}
