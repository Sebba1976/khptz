# Windows installation and automatic startup

Run the Windows installer once with administrator approval. It installs KH Studio under **Program Files**, makes its Start menu shortcut available to every Windows profile, and registers KH Studio in the machine-wide Windows startup list. Standard users do not need administrator rights for everyday operation.

At each user's sign-in, Windows starts `KH Studio.exe --background`. KH Studio stays in the notification area near the network/volume icons; Windows may place its icon under the overflow arrow. Click its icon or choose **Open KH Studio** from its tray menu to show the controller. Opening its Start menu shortcut also shows the controller. Closing the controller returns it to the tray; **Quit** stops it for that session. The next sign-in starts it again unless startup has been disabled in Windows Startup Apps.

KH Studio prepares and launches OBS automatically when it starts and OBS is installed but closed. It uses OBS's supported `--minimize-to-tray` parameter and the executable's working directory. Before launching, it enables OBS's tray icon in the account's `user.ini`/`global.ini`, preserving other preferences and keeping `.kh-tray-backup` copies of existing files. A configured account starts the KH Studio scene collection. An already-running OBS instance keeps its current window state. First-run/recovery dialogs may still need attention on an account that has never used OBS.

Startup runs **at sign-in in the interactive user's desktop session**. OBS, USB video capture, Stream Deck and screen capture use that desktop. See [Microsoft's interactive-service guidance](https://learn.microsoft.com/en-us/windows/win32/services/interactive-services) and [OBS launch parameters](https://obsproject.com/kb/launch-parameters).

Settings, button artwork, pairing PINs and OBS scenes remain per Windows account in AppData. A new account needs its camera/OBS setup once. The admin installation makes the app and startup registration available to existing and future accounts; it does not copy one user's passwords or OBS configuration into other profiles. Install OBS Studio and Elgato Stream Deck for all users as well if every account needs them.

Use one signed-in operator session at a time, signing out before changing operators. The USB device and local control ports are machine resources. KH Studio detects another account's controller and asks you to sign that account out. Background startup errors are written to `%APPDATA%/KH Studio/startup-error.log`; opening KH Studio manually shows the error.

Uninstall requires administrator approval and removes the machine startup entry and application shortcuts. Per-user settings are preserved. The portable/source ZIP does not register startup; use the Windows installer for that behavior.

Release checks install the real installer on a disposable Windows runner, verify its Program Files location and machine startup command, run the installed app in background/tray mode, then uninstall and check startup cleanup/settings preservation. A physical reboot and switching between actual Windows accounts remain local verification steps.
