import { Location } from '@angular/common';
import { Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { MOBILE_SIGNIN_PATH } from './models/mobile-signin';

@Component({
  standalone: false,
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css'],
})
export class AppComponent implements OnDestroy {
  title = 'pets.frontend.dev';
  location: any;
  logoURL: any;
  route: any;
  cookiesAccepted: boolean = !!localStorage.getItem('cookies_accepted');
  isAuthenticated: boolean = false;

  constructor(private router: Router, private loc: Location) {
    this.isAuthenticated = !!localStorage.getItem('id_token');
  }

  ngOnInit(): void {
    this.router.events.subscribe((res) => {
      const fullPath = this.loc.path();
      this.route = fullPath.split('?')[0];
      this.isAuthenticated = !!localStorage.getItem('id_token');
      // The banner moves above the mobile tab bar on app pages: re-measure after render.
      if (this.updateCookieBannerSpace) requestAnimationFrame(() => this.updateCookieBannerSpace?.());
    });
  }

  private cookieBannerObserver?: ResizeObserver;
  private updateCookieBannerSpace?: () => void;

  /**
   * While the cookie notice is shown, reserve its height (plus its offset from the
   * bottom edge) at the end of the page via --cookie-banner-space, so nothing in the
   * page flow can end up stuck underneath it.
   */
  @ViewChild('cookieBanner')
  set cookieBanner(ref: ElementRef<HTMLElement> | undefined) {
    this.cookieBannerObserver?.disconnect();
    this.cookieBannerObserver = undefined;
    this.updateCookieBannerSpace = undefined;
    const root = document.documentElement;
    if (!ref) {
      root.style.removeProperty('--cookie-banner-space');
      return;
    }
    const el = ref.nativeElement;
    // Height + the CSS `bottom` offset (not getBoundingClientRect: the entry animation
    // translates the banner, which would under-measure it).
    const update = () => {
      const bottom = parseFloat(getComputedStyle(el).bottom) || 0;
      root.style.setProperty('--cookie-banner-space', `${Math.ceil(el.offsetHeight + bottom)}px`);
    };
    this.updateCookieBannerSpace = update;
    // The tab-bar modifier class is bound in the same change detection pass; measure after it.
    requestAnimationFrame(update);
    if (typeof ResizeObserver !== 'undefined') {
      this.cookieBannerObserver = new ResizeObserver(update);
      this.cookieBannerObserver.observe(el);
    }
  }

  /**
   * "Skip to main content": stay on the current page (a bare #fragment would resolve against
   * <base href="/"> and open the home page) and move focus to the page content, past the
   * header and the side menu, so the next Tab lands in the page itself.
   */
  skipToContent(event: Event): void {
    event.preventDefault();
    const target = document.getElementById('page-content');
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }

  acceptCookies(): void {
    localStorage.setItem('cookies_accepted', '1');
    this.cookiesAccepted = true;
  }

  ngOnDestroy(): void {
    this.cookieBannerObserver?.disconnect();
  }

  /**
   * Check if current route is a public-facing page
   * Public pages should have a friendly design without sidebar
   */
  isPublicPage(): boolean {
    const publicRoutes = ['', '/', '/home-next', '/home-old', '/login', '/register', '/register/pet-seeker', '/register/from-message', '/reset-password', '/verify-email', '/auth/callback', MOBILE_SIGNIN_PATH, '/search-pets', '/privacy-policy', '/terms-of-use', '/cookie-policy', '/acceptable-use-policy', '/breeder-agreement', '/refund-policy'];
    if (publicRoutes.includes(this.route)) return true;
    // Dynamic public routes
    if (this.route?.startsWith('/breeder/')) return true;
    if (this.route?.startsWith('/offspring/')) return true;
    if (this.route?.startsWith('/litter/')) return true;
    return false;
  }
}
