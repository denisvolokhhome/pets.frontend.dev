import { Component, EventEmitter, HostListener, Input, OnInit, Output, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { from, of } from 'rxjs';
import { catchError, concatMap, map, toArray } from 'rxjs/operators';
import { OffspringService, OffspringCreate } from '../../services/offspring.service';
import { ToastService } from '../../services/toast.service';
import { todayCalendarDate } from '../../utils/calendar-date';
import { PetSex, isPetSex, sexWord, suggestPetName } from '../../utils/pet-names';

@Component({
  standalone: false,
  selector: 'app-offspring-modal',
  templateUrl: './offspring-modal.component.html',
  styleUrls: ['./offspring-modal.component.css']
})
export class OffspringModalComponent implements OnInit {
  @Input() breedingId!: string;
  @Input() breedDisplay!: string;
  @Input() breedId!: number | null;
  @Input() parentPets!: any[];
  @Output() close = new EventEmitter<void>();
  @Output() offspringAdded = new EventEmitter<void>();

  offspringForm!: FormGroup;
  isSubmitting: boolean = false;

  readonly MAX_PHOTOS = 5;
  /** Chosen photos in order; the first is the main photo. Previews live in <app-photo-uploader>. */
  imageFiles: File[] = [];
  /** Upper bound for the date picker (local date, yyyy-MM-dd). */
  readonly today = todayCalendarDate();

  constructor(
    private fb: FormBuilder,
    private offspringService: OffspringService,
    private toastr: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.initializeForm();
  }

  initializeForm(): void {
    this.offspringForm = this.fb.group({
      name: [''],
      gender: ['', Validators.required],
      date_of_birth: [this.today, Validators.required],
      status: ['Available'],
      price: [''],
      color_markings: [''],
      description: [''],
      // New listings are public by default; the breeder can untick to keep it private
      is_published: [true]
    });
  }

  /** Sex the "Suggest" name button works from; null until a gender is chosen. */
  get nameSex(): PetSex | null {
    const gender = this.offspringForm?.value.gender;
    return isPetSex(gender) ? gender : null;
  }

  get nameSexWord(): string {
    return this.nameSex ? sexWord(this.nameSex) : '';
  }

  /** Fill Name with a random boy or girl name; each click gives another one. */
  suggestName(): void {
    const sex = this.nameSex;
    if (!sex) return;
    const name = this.offspringForm.get('name')!;
    name.setValue(suggestPetName(sex, name.value));
    name.markAsDirty();
  }

  onSubmit(): void {
    if (this.offspringForm.invalid) {
      this.toastr.warning('Please fill in all required fields', 'Validation Error');
      return;
    }

    this.isSubmitting = true;

    const formValue = this.offspringForm.value;
    
    // Parse breeding_id to integer
    const breedingIdInt = parseInt(this.breedingId, 10);
    if (isNaN(breedingIdInt)) {
      this.toastr.error('Invalid breeding ID', 'Error');
      this.isSubmitting = false;
      return;
    }
    
    // Prepare offspring data for the API
    const offspringData: OffspringCreate = {
      breeding_id: breedingIdInt,
      name: formValue.name || null,
      gender: formValue.gender as 'Male' | 'Female',
      date_of_birth: formValue.date_of_birth,
      status: formValue.status || 'Available',
      price: formValue.price ? parseFloat(formValue.price) : null,
      color_markings: formValue.color_markings || null,
      description: formValue.description || null,
      is_published: !!formValue.is_published
    };

    this.offspringService.createOffspring(offspringData).subscribe({
      next: (offspring) => this.uploadPhotos(offspring.id, !!offspring.is_published),
      error: (error) => {
        console.error('Error adding offspring:', error);
        const errorMsg = error?.message || error?.error?.detail || 'Failed to add offspring';
        this.toastr.error(errorMsg, 'Error');
        this.isSubmitting = false;
        this.cdr.detectChanges();
      }
    });
  }

  /** Upload the chosen photos one by one; a failed photo doesn't undo the new offspring. */
  private uploadPhotos(offspringId: string, isPublished: boolean): void {
    from(this.imageFiles).pipe(
      concatMap(file => this.offspringService.uploadOffspringImage(offspringId, file).pipe(
        catchError(() => of(null))
      )),
      toArray(),
      // The first photo that made it becomes the main photo, as the form promises
      concatMap(images => {
        const first = images.find(img => !!img);
        return first
          ? this.offspringService.setPrimaryImage(offspringId, first.id).pipe(
              catchError(() => of(null)), map(() => images))
          : of(images);
      })
    ).subscribe(images => {
      const failed = images.filter(img => !img).length;
      this.isSubmitting = false;
      this.offspringAdded.emit();
      this.toastr.success(
        isPublished
          ? 'Pet seekers can now see it on the map and your breeder page.'
          : 'It is hidden from pet seekers until you publish it.',
        'Offspring added'
      );
      if (failed) {
        this.toastr.warning(
          `${failed} photo(s) could not be uploaded. You can add them from Edit.`,
          'Some photos failed'
        );
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.isSubmitting) this.onClose();
  }

  onClose(): void {
    this.close.emit();
  }
}
