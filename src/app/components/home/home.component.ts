import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from 'src/environments/environment';

interface Feature {
  icon: string;
  title: string;
  description: string;
  serviceProvidersOnly?: boolean;
}

interface Step {
  number: number;
  title: string;
  description: string;
  icon: string;
}

@Component({
  standalone: false,
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css']
})
export class HomeComponent {
  features: Feature[] = ([
    {
      icon: 'pets',
      title: 'Manage Your Pets',
      description: 'Easily track and manage your breeding program with comprehensive pet profiles, health records, and lineage information.'
    },
    {
      icon: 'health_and_safety',
      title: 'Health Tracking',
      description: 'Keep detailed health records including vaccinations, microchip information, and veterinary visits all in one place.'
    },
    {
      icon: 'verified_user',
      title: 'Connect Safely',
      description: 'Build trust with verified breeder profiles and secure communication channels to connect with potential pet families.'
    },
    {
      icon: 'content_cut',
      title: 'Pet Services',
      description: 'Find trusted groomers, dog walkers, pet sitters, trainers, and more — all in one place, searchable by location.',
      serviceProvidersOnly: true
    }
  ] as Feature[]).filter(f => !f.serviceProvidersOnly || environment.enableServiceProviders);

  breederSteps: Step[] = [
    {
      number: 1,
      title: 'Register',
      description: 'Create your breeder account and set up your profile with your breeding program details.',
      icon: 'person_add'
    },
    {
      number: 2,
      title: 'Create Profile',
      description: 'Build your professional breeder profile with photos, certifications, and breeding philosophy.',
      icon: 'badge'
    },
    {
      number: 3,
      title: 'List Offspring',
      description: 'Add your parent pets and available offspring with detailed health records and photos.',
      icon: 'pets'
    },
    {
      number: 4,
      title: 'Connect',
      description: 'Communicate with potential families and find the perfect homes for your pets.',
      icon: 'handshake'
    }
  ];

  petSeekerSteps: Step[] = [
    {
      number: 1,
      title: 'Browse',
      description: 'Explore available pets from verified breeders with detailed profiles and photos.',
      icon: 'search'
    },
    {
      number: 2,
      title: 'Contact',
      description: 'Reach out to breeders directly to learn more about available pets and ask questions.',
      icon: 'mail'
    },
    {
      number: 3,
      title: 'Meet',
      description: 'Arrange visits to meet the pets in person and get to know the breeder.',
      icon: 'groups'
    },
    {
      number: 4,
      title: 'Adopt',
      description: 'Complete the adoption process and welcome your new family member home.',
      icon: 'home'
    }
  ];

  // Service provider accounts are hidden pre-launch behind this flag.
  readonly serviceProvidersEnabled = environment.enableServiceProviders;
  readonly billingEnabled = environment.enableBilling;

  selectedFlow: 'breeder' | 'petSeeker' | 'serviceProvider' = 'breeder';

  serviceProviderSteps: Step[] = [
    {
      number: 1,
      title: 'Register',
      description: 'Create a Service Provider account and select the categories that describe your services (grooming, walking, sitting, training, and more).',
      icon: 'person_add'
    },
    {
      number: 2,
      title: 'Set Up Profile',
      description: 'Add your business name, description, profile image, and contact information so pet owners can reach you.',
      icon: 'badge'
    },
    {
      number: 3,
      title: 'Add Locations',
      description: 'Add the areas where you offer your services. Each location is geocoded so nearby pet owners can find you on the map.',
      icon: 'location_on'
    },
    {
      number: 4,
      title: 'List Services',
      description: 'Create individual service listings with pricing, descriptions, and the locations where each service is available.',
      icon: 'content_cut'
    }
  ];

  constructor(private router: Router) {}

  selectFlow(flow: 'breeder' | 'petSeeker' | 'serviceProvider'): void {
    if (flow === 'serviceProvider' && !this.serviceProvidersEnabled) {
      return;
    }
    this.selectedFlow = flow;
  }

  get currentSteps(): Step[] {
    if (this.selectedFlow === 'breeder') return this.breederSteps;
    if (this.selectedFlow === 'serviceProvider') return this.serviceProviderSteps;
    return this.petSeekerSteps;
  }

  navigateToBreederRegister(): void {
    this.router.navigate(['/register'], { queryParams: { type: 'breeder' } });
  }

  navigateToPetSeekerRegister(): void {
    this.router.navigate(['/register'], { queryParams: { type: 'pet_seeker' } });
  }

  navigateToServiceProviderRegister(): void {
    if (!this.serviceProvidersEnabled) {
      return;
    }
    this.router.navigate(['/register'], { queryParams: { type: 'service' } });
  }

  navigateToPets(): void {
    this.router.navigate(['/pets']);
  }

  navigateToSearchPets(): void {
    this.router.navigate(['/search-pets'], { queryParams: { view: 'pets' } });
  }
}
