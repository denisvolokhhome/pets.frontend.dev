import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from 'src/app/services/auth.service';
import { environment } from 'src/environments/environment';

@Component({
  standalone: false,
  selector: 'app-settings',
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.css']
})
export class SettingsComponent {
  readonly waitlistEnabled = environment.enableWaitlist;
  readonly billingEnabled = environment.enableBilling;
  readonly searchAlertsEnabled = environment.enableSearchAlerts;
  
  constructor(
    private router: Router,
    public authService: AuthService
  ) {}
  
  get isBreeder(): boolean {
    return this.authService.isBreeder;
  }

  get isPetSeeker(): boolean {
    return this.authService.isPetSeeker;
  }

  get isServiceProvider(): boolean {
    return this.authService.isServiceProvider;
  }
  
  navigateToSection(section: string): void {
    this.router.navigate(['/settings', section]);
  }
  
  isActive(section: string): boolean {
    return this.router.url.includes(`/settings/${section}`);
  }
}
