import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-avatar',
  templateUrl: './avatar.component.html',
  styleUrls: ['./avatar.component.scss'],
})
export class AvatarComponent {
  readonly initials = input<string>();
  readonly size = input<number>(100);

  public fontSize = computed(() => this.size() * 0.34);
  public backgroundColor = '#b58927';
}
