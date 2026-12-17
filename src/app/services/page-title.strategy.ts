import { Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';

/** Title of pages without their own (the home page), and of index.html before the app starts. */
export const DEFAULT_TITLE = 'Breedly - Pet Breeding Management Platform';

/** "Find a pet" -> "Find a pet | Breedly" */
export function pageTitle(page?: string | null): string {
  return page ? `${page} | Breedly` : DEFAULT_TITLE;
}

/**
 * Route data for pages whose title depends on a query parameter, e.g. the sign-up role:
 *   data: { titleByQuery: { param: 'type', values: { breeder: 'Create a breeder account' } } }
 * Unlisted values fall back to the route's `title`.
 */
export interface TitleByQuery {
  param: string;
  values: Record<string, string>;
}

/**
 * Sets the browser tab title on every navigation (direct load, links, Back/Forward and
 * query-parameter changes) from the deepest route's `title`, as "<page> | Breedly".
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  constructor(private readonly title: Title) {
    super();
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.title.setTitle(pageTitle(this.pageName(snapshot)));
  }

  private pageName(snapshot: RouterStateSnapshot): string | undefined {
    let route: ActivatedRouteSnapshot = snapshot.root;
    while (route.firstChild) route = route.firstChild;
    const byQuery = route.data?.['titleByQuery'] as TitleByQuery | undefined;
    const fromQuery = byQuery?.values[route.queryParamMap.get(byQuery.param) ?? ''];
    return fromQuery ?? this.buildTitle(snapshot);
  }
}
