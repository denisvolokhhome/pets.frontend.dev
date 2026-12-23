import { Component, Input, OnInit, OnChanges, SimpleChanges, Output, EventEmitter, ChangeDetectorRef } from '@angular/core';
import { FormControl, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PhotoUploaderComponent, UploaderPhoto } from '../photo-uploader/photo-uploader.component';
import { OffspringService, OffspringRead, OffspringCreate, OffspringUpdate, OffspringImage } from 'src/app/services/offspring.service';
import { DataService } from 'src/app/services/data.service';
import { ToastService } from 'src/app/services/toast.service';
import { IBreeding } from 'src/app/models/breeding';
import { activeBreedings } from 'src/app/utils/offspring-prereq';
import { ConfirmService } from 'src/app/services/confirm.service';
import { todayCalendarDate } from 'src/app/utils/calendar-date';
import { PetSex, isPetSex, sexWord, suggestPetName } from 'src/app/utils/pet-names';

@Component({
  standalone: true,
  selector: 'app-offspring-edit',
  templateUrl: './offspring-edit.component.html',
  styleUrls: ['./offspring-edit.component.css'],
  imports: [CommonModule, ReactiveFormsModule, RouterLink, PhotoUploaderComponent]
})
export class OffspringEditComponent implements OnInit, OnChanges {

  constructor(
    private confirmService: ConfirmService,
    private offspringService: OffspringService,
    private dataService: DataService,
    private toastr: ToastService,
    private cdr: ChangeDetectorRef
  ){
    this.maxDate = new Date();
  }

  @Input() offspring: OffspringRead | null = null;
  @Input() mode: 'create' | 'edit' = 'create';
  @Output() offspringSaved = new EventEmitter<void>();
  @Output() modalClosed = new EventEmitter<void>();
  /** A stored photo changed (e.g. rotated): its URL changed, so lists must reload. */
  @Output() imagesUpdated = new EventEmitter<void>();

  breedings: IBreeding[] = [];
  maxDate: Date;
  /** New photos, uploaded after the offspring is saved. Previews live in <app-photo-uploader>. */
  imageFiles: File[] = [];
  /** Stored photos in display order (the main photo first). */
  get existingImages(): OffspringImage[] { return this._existingImages; }
  set existingImages(images: OffspringImage[]) {
    this._existingImages = images;
    this.photos = images.map(img => ({ id: img.id, url: this.getImageUrl(img.image_url) }));
  }
  private _existingImages: OffspringImage[] = [];
  /** The stored photos as the photo uploader sees them. */
  photos: UploaderPhoto[] = [];
  /** True while a set-primary request is in flight. */
  isSettingPrimary = false;
  /** True while a photo reorder request is in flight; blocks overlapping reorders. */
  isReordering = false;
  rotatingImageId: string | null = null;
  readonly MAX_PHOTOS = 5;
  
  isLoadingBreedings: boolean = false;
  isSaving: boolean = false;
  isUploadingImage: boolean = false;

  statusOptions = [
    { label: 'Available', value: 'Available' },
    { label: 'Reserved', value: 'Reserved' },
    { label: 'Sold', value: 'Sold' },
    { label: 'Archived', value: 'Archived' }
  ];

  genderOptions = [
    { label: 'Male', value: 'Male' },
    { label: 'Female', value: 'Female' }
  ];

  form = new FormGroup({
    breeding_id: new FormControl<number | null>(null, [Validators.required]),
    name: new FormControl<string>(''),
    gender: new FormControl<string>('Male', [Validators.required]),
    // New offspring default to today's local date; editing loads the saved date
    date_of_birth: new FormControl<string | null>(todayCalendarDate(), [Validators.required]),
    status: new FormControl<string>('Available', [Validators.required]),
    price: new FormControl<number | null>(null, [Validators.min(0)]),
    description: new FormControl<string>(''),
    color_markings: new FormControl<string>(''),
    is_published: new FormControl<boolean>(true, { nonNullable: true })
  });

  ngOnInit(): void {
    this.loadBreedings();
    
    if (this.offspring) {
      this.loadExistingImages();
      this.populateForm();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['offspring'] && this.offspring) {
      this.imageFiles = [];
      this.existingImages = [];
      this.loadExistingImages();
      this.populateForm();
    }
  }

  loadBreedings(): void {
    this.isLoadingBreedings = true;
    this.dataService.getBreedings().subscribe({
      next: (breedings) => {
        // Offspring can't be added to a voided breeding
        this.breedings = activeBreedings(breedings);
        this.isLoadingBreedings = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error loading breedings:', error);
        this.toastr.error('Failed to load breedings', 'Error');
        this.isLoadingBreedings = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadExistingImages(): void {
    if (!this.offspring) return;
    
    if (this.offspring.images && this.offspring.images.length > 0) {
      // The main (primary) photo first
      const images = this.offspring.images;
      const primary = images.find(img => img.is_primary);
      this.existingImages = primary ? [primary, ...images.filter(img => img !== primary)] : [...images];
    } else {
      this.existingImages = [];
    }
  }

  populateForm(): void {
    if (!this.offspring) return;

    this.imageFiles = [];

    this.form.patchValue({
      breeding_id: this.offspring.breeding_id,
      name: this.offspring.name || '',
      gender: this.offspring.gender,
      date_of_birth: this.offspring.date_of_birth,
      status: this.offspring.status,
      price: this.offspring.price,
      description: this.offspring.description || '',
      color_markings: this.offspring.color_markings || '',
      is_published: !!this.offspring.is_published
    });

    // Disable immutable fields in edit mode
    if (this.mode === 'edit') {
      this.form.get('breeding_id')?.disable();
      this.form.get('gender')?.disable();
      this.form.get('date_of_birth')?.disable();
    }
  }

  async removeExistingImage(imageId: string): Promise<void> {
    if (!this.offspring) return;
    
    if (await this.confirmService.confirm({ title: 'Delete photo?', message: 'This photo will be permanently removed.', confirmText: 'Delete', danger: true })) {
      this.offspringService.deleteOffspringImage(this.offspring.id, imageId).subscribe({
        next: () => {
          this.existingImages = this.existingImages.filter(img => img.id !== imageId);
          this.toastr.success('Image deleted successfully', 'Success');
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Error deleting image:', error);
          this.toastr.error('Failed to delete image', 'Error');
        }
      });
    }
  }

  setPrimaryImage(image: OffspringImage): void {
    if (!this.offspring) return;

    this.isSettingPrimary = true;
    this.offspringService.setPrimaryImage(this.offspring.id, image.id).subscribe({
      next: () => {
        this.isSettingPrimary = false;
        this.existingImages = this.existingImages.map(img => ({
          ...img,
          is_primary: img.id === image.id
        }));
        this.imagesUpdated.emit();
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.isSettingPrimary = false;
        console.error('Error setting primary image:', error);
        this.toastr.error('Failed to set primary image', 'Error');
        this.cdr.detectChanges();
      }
    });
  }

  rotateById(imageId: string): void {
    const image = this.existingImages.find(img => img.id === imageId);
    if (image) this.rotateImage(image);
  }

  rotateImage(image: OffspringImage): void {
    if (!this.offspring || this.rotatingImageId !== null) return;
    this.rotatingImageId = image.id;
    this.offspringService.rotateOffspringImage(this.offspring.id, image.id, 90).subscribe({
      next: (rotated) => {
        this.existingImages = this.existingImages.map(img =>
          img.id === rotated.id ? { ...img, image_path: rotated.image_path, image_url: rotated.image_url } : img
        );
        this.imagesUpdated.emit();
        this.rotatingImageId = null;
        this.cdr.detectChanges();
      },
      error: () => {
        this.rotatingImageId = null;
        this.toastr.error('Failed to rotate photo', 'Error');
        this.cdr.detectChanges();
      }
    });
  }

  /**
   * New order from the photo uploader (drag, Shift+arrows or "make main").
   * Saves the order, then makes the first photo the primary one if it isn't.
   */
  onExistingReorder(next: UploaderPhoto[]): void {
    if (!this.offspring || this.isReordering) return;
    const previous = this.existingImages;
    const byId = new Map(previous.map(img => [img.id, img]));
    this.existingImages = next.map(p => byId.get(String(p.id))!).filter(Boolean);
    this.reorderImages(previous);
  }

  reorderImages(previous: OffspringImage[] = this.existingImages): void {
    if (!this.offspring) return;

    const imageIds = this.existingImages.map(img => img.id);
    this.isReordering = true;
    this.offspringService.reorderImages(this.offspring.id, imageIds).subscribe({
      next: (updatedImages) => {
        this.isReordering = false;
        // Keep the order we asked for; take paths and the primary flag from the server.
        const fresh = new Map((updatedImages || []).map(img => [img.id, img]));
        this.existingImages = this.existingImages.map(img => fresh.get(img.id) ?? img);
        const first = this.existingImages[0];
        if (first && !first.is_primary) {
          this.setPrimaryImage(first);
        } else {
          this.imagesUpdated.emit();
        }
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.isReordering = false;
        this.existingImages = previous;
        console.error('Error reordering images:', error);
        this.toastr.error('Failed to reorder images', 'Error');
        this.cdr.detectChanges();
      }
    });
  }

  getBreedingDisplay(breeding: IBreeding | undefined): string {
    if (!breeding) return 'Unknown Breeding';
    
    if (!breeding.parent_pets || breeding.parent_pets.length === 0) {
      return `Breeding #${breeding.id}`;
    }

    const breedNames = breeding.parent_pets
      .map(pet => pet.breed_name)
      .filter((name, index, self) => name && self.indexOf(name) === index);

    if (breedNames.length === 0) {
      return `Breeding #${breeding.id}`;
    } else if (breedNames.length === 1) {
      return `Breeding #${breeding.id} - ${breedNames[0]}`;
    } else {
      return `Breeding #${breeding.id} - ${breedNames.join(' + ')}`;
    }
  }

  getBreedingById(breedingId: number): IBreeding | undefined {
    return this.breedings.find(b => Number(b.id) === Number(breedingId));
  }

  getImageUrl(imagePath: string | undefined): string {
    if (!imagePath) return '';
    
    const apiHost = this.dataService.apiurl.replace('/api', '');
    return `${apiHost}${imagePath}`;
  }

  modalClose(): void {
    this.modalClosed.emit();
  }

  submit(): void {
    if (this.form.invalid) {
      this.toastr.error('Please fill in all required fields', 'Validation Error');
      return;
    }

    this.isSaving = true;

    if (this.mode === 'create') {
      this.createOffspring();
    } else {
      this.updateOffspring();
    }
  }

  createOffspring(): void {
    const formValue = this.form.getRawValue();
    
    const offspringData: OffspringCreate = {
      breeding_id: formValue.breeding_id!,
      name: formValue.name || null,
      gender: formValue.gender as 'Male' | 'Female',
      date_of_birth: formValue.date_of_birth!,
      status: formValue.status as 'Available' | 'Reserved' | 'Sold' | 'Archived',
      price: formValue.price || null,
      description: formValue.description || null,
      color_markings: formValue.color_markings || null,
      is_published: formValue.is_published
    };

    this.offspringService.createOffspring(offspringData).subscribe({
      next: (offspring) => {
        // If there are new images to upload, upload them sequentially
        if (this.imageFiles.length > 0) {
          this.offspring = offspring; // Set offspring for image upload
          this.uploadImagesSequentially(0);
        } else {
          this.toastr.success('Offspring created successfully', 'Success');
          this.isSaving = false;
          this.offspringSaved.emit();
        }
      },
      error: (error) => {
        console.error('Error creating offspring:', error);
        this.toastr.error(error.message || 'Failed to create offspring', 'Error');
        this.isSaving = false;
        this.cdr.detectChanges();
      }
    });
  }

  updateOffspring(): void {
    if (!this.offspring) return;

    const formValue = this.form.getRawValue();
    
    const offspringData: OffspringUpdate = {
      name: formValue.name || null,
      status: formValue.status as 'Available' | 'Reserved' | 'Sold' | 'Archived',
      price: formValue.price || null,
      description: formValue.description || null,
      color_markings: formValue.color_markings || null,
      is_published: formValue.is_published
    };

    this.offspringService.updateOffspring(this.offspring.id, offspringData).subscribe({
      next: () => {
        // If there are new images to upload, upload them sequentially
        if (this.imageFiles.length > 0) {
          this.uploadImagesSequentially(0);
        } else {
          this.toastr.success('Offspring updated successfully', 'Success');
          this.isSaving = false;
          this.offspringSaved.emit();
        }
      },
      error: (error) => {
        console.error('Error updating offspring:', error);
        this.toastr.error(error.message || 'Failed to update offspring', 'Error');
        this.isSaving = false;
        this.cdr.detectChanges();
      }
    });
  }

  private uploadImagesSequentially(index: number): void {
    if (!this.offspring) return;
    
    if (index >= this.imageFiles.length) {
      // All images uploaded
      this.toastr.success(`Offspring ${this.mode === 'create' ? 'created' : 'updated'} successfully`, 'Success');
      this.isSaving = false;
      this.offspringSaved.emit();
      return;
    }

    this.offspringService.uploadOffspringImage(String(this.offspring.id), this.imageFiles[index]).subscribe({
      next: () => {
        // Upload next image
        this.uploadImagesSequentially(index + 1);
      },
      error: (error) => {
        console.error(`Error uploading image ${index + 1}:`, error);
        // Continue with next image even if one fails
        this.uploadImagesSequentially(index + 1);
      }
    });
  }

  getTitle(): string {
    return this.mode === 'create' ? 'Create New Offspring' : 'Edit Offspring';
  }

  get breeding_id() {
    return this.form.controls.breeding_id as FormControl;
  }

  get name() {
    return this.form.controls.name as FormControl;
  }

  get gender() {
    return this.form.controls.gender as FormControl;
  }

  /** Sex the "Suggest" name button works from; null until a gender is chosen. */
  get nameSex(): PetSex | null {
    return isPetSex(this.gender.value) ? this.gender.value : null;
  }

  get nameSexWord(): string {
    return this.nameSex ? sexWord(this.nameSex) : '';
  }

  /** Fill Name with a random boy or girl name; each click gives another one. */
  suggestName(): void {
    const sex = this.nameSex;
    if (this.mode !== 'create' || !sex) return;
    this.name.setValue(suggestPetName(sex, this.name.value));
    this.name.markAsDirty();
  }

  get date_of_birth() {
    return this.form.controls.date_of_birth as FormControl;
  }

  get status() {
    return this.form.controls.status as FormControl;
  }

  get price() {
    return this.form.controls.price as FormControl;
  }

  get description() {
    return this.form.controls.description as FormControl;
  }

  get color_markings() {
    return this.form.controls.color_markings as FormControl;
  }
}
