import { AfterViewInit, Component, ViewEncapsulation } from '@angular/core';
import { TopBar } from '../components/top-bar/top-bar';
import { LeftPanel } from '../components/left-panel/left-panel';
import { Stage } from '../components/stage/stage';
import { RightPanel } from '../components/right-panel/right-panel';
import { LocationDialog } from '../components/location-dialog/location-dialog';
import { DeviceOverviewDialog } from '../components/device-overview-dialog/device-overview-dialog';
import { CadLayersDialog } from '../components/cad-layers-dialog/cad-layers-dialog';
import { UsersDialog } from '../components/users-dialog/users-dialog';
import { DeviceDialog } from '../components/device-dialog/device-dialog';
import { startTwin } from '../engine/boot';

/** The digital twin page. Once every panel and dialog is on screen, it starts the 3D engine and the simulation. */
@Component({
  selector: 'app-twin-page',
  templateUrl: './twin-page.html',
  styleUrl: './twin-page.css',
  imports: [TopBar, LeftPanel, Stage, RightPanel, LocationDialog, DeviceOverviewDialog, CadLayersDialog, UsersDialog, DeviceDialog],
  encapsulation: ViewEncapsulation.None,
})
export class TwinPage implements AfterViewInit {
  ngAfterViewInit(): void {
    startTwin();
  }
}
