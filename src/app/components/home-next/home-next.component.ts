import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from 'src/environments/environment';
import { AuthService } from '../../services/auth.service';

type Role = 'petSeeker' | 'breeder' | 'serviceProvider';

interface RoleOption {
  id: Role;
  icon: string;
  title: string;
  description: string;
  registerType: string;
  cta: string;
}

interface Step {
  title: string;
  description: string;
}

/** A made-up listing that shows what a real one contains. Never saved or linked. */
interface SamplePet {
  name: string;
  price: string;
  meta: string;
  image: string;
  status: 'Available' | 'Reserved';
  /** Health facts about this pet. */
  chips: string[];
  /** Breeder (kennel) name and its state, shown above the price. */
  kennel: string;
  region: string;
}

/**
 * Preview of the new visual direction (warm "oat / clay / pine" palette,
 * Literata + Onest). Lives at /home-next and does not replace HomeComponent.
 */
@Component({
  selector: 'app-home-next',
  standalone: false,
  templateUrl: './home-next.component.html',
  styleUrls: ['./home-next.component.css']
})
export class HomeNextComponent {
  readonly serviceProvidersEnabled = environment.enableServiceProviders;
  readonly billingEnabled = environment.enableBilling;
  readonly img = 'assets/new-design/';

  readonly roles: RoleOption[] = ([
    {
      id: 'petSeeker',
      icon: 'bi-search-heart',
      title: "I'm looking for a puppy or kitten",
      description: 'Search the map, save favorites, message breeders',
      registerType: 'pet_seeker',
      cta: 'Continue as pet seeker'
    },
    {
      id: 'breeder',
      icon: 'bi-house-heart',
      title: "I'm a breeder",
      description: 'Kennel profile, litters, health records and documents',
      registerType: 'breeder',
      cta: 'Continue as breeder'
    },
    {
      id: 'serviceProvider',
      icon: 'bi-shop',
      title: 'I run a pet business',
      description: 'Grooming, walking, sitting, training — listed by location',
      registerType: 'service',
      cta: 'Continue as service provider'
    }
  ] as RoleOption[]).filter(r => r.id !== 'serviceProvider' || this.serviceProvidersEnabled);

  selectedRole: Role = 'petSeeker';

  readonly steps: Record<Role, Step[]> = {
    petSeeker: [
      { title: 'Browse', description: 'Search the map for available pets from breeders near you.' },
      { title: 'Check', description: 'See health records, documents and reviews before you reach out.' },
      { title: 'Talk', description: 'Message the breeder about a specific puppy or kitten.' },
      { title: 'Bring home', description: 'Arrange a visit and welcome your new family member.' }
    ],
    breeder: [
      { title: 'Register', description: 'Create your breeder account in a couple of minutes.' },
      { title: 'Build your profile', description: 'Add photos, parents, certifications and your program.' },
      { title: 'List litters', description: 'Publish offspring with health records and documents.' },
      { title: 'Find families', description: 'Answer messages and choose the right homes.' }
    ],
    serviceProvider: [
      { title: 'Register', description: 'Pick the categories that describe your services.' },
      { title: 'Set up profile', description: 'Business name, photo and contact details.' },
      { title: 'Add locations', description: 'Each one is geocoded so owners nearby find you.' },
      { title: 'List services', description: 'Pricing and descriptions for every service you offer.' }
    ]
  };

  readonly samplePets: SamplePet[] = [
    { name: 'Juno', price: '$1,800', meta: 'Siberian Husky · Female · 8 weeks', image: 'pet-husky.webp', status: 'Available', chips: ['Vet checked', 'Microchipped'], kennel: 'Northwind Huskies', region: 'Colorado' },
    { name: 'Maple', price: '$3,200', meta: 'Cavapoo · Female · 9 weeks', image: 'pet-cavapoo.webp', status: 'Available', chips: ['Health tested parents', 'Vaccinated'], kennel: 'Sunny Creek Doodles', region: 'Texas' },
    { name: 'Copper', price: '$1,500', meta: 'American Staffordshire Terrier · Male · 12 weeks', image: 'pet-staffy.webp', status: 'Reserved', chips: ['DNA tested', 'Vaccinated'], kennel: 'Red Clay Staffords', region: 'Georgia' },
    { name: 'Biscuit', price: '$2,400', meta: 'Pembroke Welsh Corgi · Male · 10 weeks', image: 'pet-corgi.webp', status: 'Available', chips: ['Vet checked', 'Crate trained'], kennel: 'Bluebonnet Corgis', region: 'Texas' }
  ];

  constructor(private router: Router, private authService: AuthService) {}

  get currentRole(): RoleOption {
    return this.roles.find(r => r.id === this.selectedRole) ?? this.roles[0];
  }

  get currentSteps(): Step[] {
    return this.steps[this.selectedRole];
  }

  selectRole(role: Role): void {
    this.selectedRole = role;
  }

  continueWithRole(): void {
    this.router.navigate(['/register'], { queryParams: { type: this.currentRole.registerType } });
  }

  register(type: 'breeder' | 'pet_seeker'): void {
    // Signed-in users have nothing to register: send them to their workspace.
    if (this.authService.hasValidToken()) {
      this.router.navigate([this.authService.isBreeder ? '/pets' : '/dashboard']);
      return;
    }
    this.router.navigate(['/register'], { queryParams: { type } });
  }

  /** "Find your pet" opens the search in Pets (?view=pets), not the last used view. */
  findPet(): void {
    this.router.navigate(['/search-pets'], { queryParams: { view: 'pets' } });
  }
}
