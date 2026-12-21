import { Injectable } from '@angular/core';
import { Router, UrlTree } from '@angular/router';
import { environment } from 'src/environments/environment';

/** Hides the search alert pages while the feature is off. Role guards are composed separately. */
@Injectable({
  providedIn: 'root',
})
export class SearchAlertsGuard {
  constructor(private router: Router) {}

  canActivate(): boolean | UrlTree {
    return environment.enableSearchAlerts ? true : this.router.parseUrl('/dashboard');
  }
}
