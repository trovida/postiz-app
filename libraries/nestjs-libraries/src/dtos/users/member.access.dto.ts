import { IsBoolean, IsDefined } from 'class-validator';

// Trovida: suspending a store owner ends their Postiz access to the store's
// organisation; lifting the suspension restores it.
export class MemberAccessDto {
  @IsDefined()
  @IsBoolean()
  disabled: boolean;
}
