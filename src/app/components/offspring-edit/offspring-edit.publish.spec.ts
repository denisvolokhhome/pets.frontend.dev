import { of } from 'rxjs';
import { OffspringEditComponent } from './offspring-edit.component';

describe('OffspringEditComponent publish checkbox', () => {
  let svc: jasmine.SpyObj<any>;
  let cmp: OffspringEditComponent;

  beforeEach(() => {
    svc = jasmine.createSpyObj('OffspringService', ['updateOffspring', 'createOffspring']);
    svc.updateOffspring.and.returnValue(of({}));
    svc.createOffspring.and.returnValue(of({ id: 'new' }));
    const toastr = jasmine.createSpyObj('ToastService', ['success', 'error']);
    const cdr = jasmine.createSpyObj('ChangeDetectorRef', ['detectChanges', 'markForCheck']);
    cmp = new OffspringEditComponent({} as any, svc, {} as any, toastr, cdr);
  });

  it('pre-fills from the offspring and sends is_published on update', () => {
    cmp.mode = 'edit';
    cmp.offspring = { id: 'o1', breeding_id: 1, gender: 'Male', date_of_birth: '2026-11-08',
                      status: 'Available', price: null, is_published: false } as any;
    cmp.populateForm();
    expect(cmp.form.get('is_published')!.value).toBeFalse();

    cmp.form.get('is_published')!.setValue(true);
    cmp.updateOffspring();
    expect(svc.updateOffspring).toHaveBeenCalledWith('o1', jasmine.objectContaining({ is_published: true }));
  });

  it('sends is_published on create (visible by default)', () => {
    cmp.mode = 'create';
    cmp.form.patchValue({ breeding_id: 1, gender: 'Female', date_of_birth: '2026-11-08' });
    cmp.createOffspring();
    expect(svc.createOffspring).toHaveBeenCalledWith(jasmine.objectContaining({ is_published: true }));
  });

  it('suggests names only when adding a puppy, never over a saved name', () => {
    cmp.mode = 'edit';
    cmp.offspring = { id: 'o1', breeding_id: 1, name: 'Biscuit', gender: 'Male', date_of_birth: '2026-11-08',
                      status: 'Available', price: null, is_published: true } as any;
    cmp.populateForm();
    cmp.suggestName();
    expect(cmp.form.get('name')!.value).toBe('Biscuit');

    cmp.mode = 'create';
    cmp.suggestName();
    expect(cmp.form.get('name')!.value).not.toBe('Biscuit');
  });

  it('starts a new offspring as Male, so Suggest offers boy names', () => {
    cmp.mode = 'create';
    expect(cmp.form.get('gender')!.value).toBe('Male');
    expect(cmp.nameSexWord).toBe('boy');
  });
});
