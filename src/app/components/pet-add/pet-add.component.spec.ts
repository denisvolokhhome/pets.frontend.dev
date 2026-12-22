import { Subject, throwError } from 'rxjs';
import { PetAddComponent } from './pet-add.component';

describe('PetAddComponent submit', () => {
  let dataService: jasmine.SpyObj<any>;
  let modalService: jasmine.SpyObj<any>;
  let toastService: jasmine.SpyObj<any>;
  let component: PetAddComponent;

  beforeEach(() => {
    dataService = jasmine.createSpyObj('DataService', ['createPet', 'uploadPetImage', 'getBreeds', 'getLocations']);
    modalService = jasmine.createSpyObj('ModalService', ['close']);
    toastService = jasmine.createSpyObj('ToastService', ['success', 'error', 'warning']);
    component = new PetAddComponent(dataService, modalService, toastService);
    component.addPetForm = jasmine.createSpyObj('NgForm', ['resetForm']);
  });

  it('sends only one create request when Save is clicked repeatedly', () => {
    const response = new Subject<any>();
    dataService.createPet.and.returnValue(response);

    component.submit();
    component.submit();
    component.submit();

    expect(dataService.createPet).toHaveBeenCalledTimes(1);
    expect(component.isSaving).toBeTrue();

    response.next({ id: 'p1', name: 'Rex' });
    response.complete();

    expect(component.isSaving).toBeFalse();
  });

  it('allows a retry after the create request fails', () => {
    dataService.createPet.and.returnValue(throwError(() => new Error('boom')));

    component.submit();
    expect(component.isSaving).toBeFalse();

    component.submit();
    expect(dataService.createPet).toHaveBeenCalledTimes(2);
  });

  it('breed field: typing highlights the first match, Enter picks it instead of submitting, Escape closes', () => {
    component.breeds = [
      { id: 7, name: 'Labrador Retriever' } as any,
      { id: 8, name: 'Golden Retriever' } as any,
    ];
    component.filterBreeds({ target: { value: 'retr' } });
    expect(component.breedNav.activeIndex).toBe(0);
    const key = (k: string) => {
      const e = new KeyboardEvent('keydown', { key: k, cancelable: true });
      component.onBreedKeydown(e);
      return e;
    };
    key('ArrowDown');
    const enter = key('Enter');
    expect(enter.defaultPrevented).toBeTrue(); // the form is not submitted
    expect(component.breed_name.value).toBe('Golden Retriever');
    expect(component.breedListOpen).toBeFalse();
    expect(component.breedStatus).toBe('Golden Retriever selected');

    // Open list, nothing highlighted (focus on a filled field): Enter only closes the list
    component.onBreedFocus();
    expect(component.breedListOpen).toBeTrue();
    expect(key('Enter').defaultPrevented).toBeTrue();
    expect(component.breedListOpen).toBeFalse();

    component.filterBreeds({ target: { value: 'lab' } });
    key('Escape');
    expect(component.breedListOpen).toBeFalse();
    expect(key('Enter').defaultPrevented).toBeFalse(); // closed list: Enter submits as usual
  });
});
