import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { DEFAULT_TITLE, PageTitleStrategy, TitleByQuery } from './page-title.strategy';

@Component({ standalone: true, template: '' })
class BlankComponent {}

describe('PageTitleStrategy', () => {
  let router: Router;
  let title: Title;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: BlankComponent },
          { path: 'search-pets', component: BlankComponent, title: 'Find a pet' },
          { path: 'login', component: BlankComponent, title: 'Sign in' },
          {
            path: 'register', component: BlankComponent, title: 'Create an account',
            data: { titleByQuery: { param: 'type', values: { breeder: 'Create a breeder account', pet_seeker: 'Create an account to find a pet' } } satisfies TitleByQuery },
          },
        ]),
        { provide: TitleStrategy, useClass: PageTitleStrategy },
      ],
    });
    router = TestBed.inject(Router);
    title = TestBed.inject(Title);
  });

  it('names each page "<page> | Breedly", and the home page keeps the site title', async () => {
    await router.navigateByUrl('/search-pets');
    expect(title.getTitle()).toBe('Find a pet | Breedly');
    await router.navigateByUrl('/login');
    expect(title.getTitle()).toBe('Sign in | Breedly');
    await router.navigateByUrl('/');
    expect(title.getTitle()).toBe(DEFAULT_TITLE);
  });

  it('names the sign-up page after the role in ?type=, also when only the query changes', async () => {
    await router.navigateByUrl('/register?type=breeder');
    expect(title.getTitle()).toBe('Create a breeder account | Breedly');
    await router.navigateByUrl('/register?type=pet_seeker');
    expect(title.getTitle()).toBe('Create an account to find a pet | Breedly');
    await router.navigateByUrl('/register');
    expect(title.getTitle()).toBe('Create an account | Breedly');
  });
});
