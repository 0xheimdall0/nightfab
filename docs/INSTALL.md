# Installing Nightfab on your iPhone (no Mac needed)

Nightfab is not on the App Store. GitHub builds an **unsigned** app file
(`Nightfab.ipa`). **SideStore**, an app on your iPhone, signs it with your free
Apple Account and installs it. You do the first setup once from your Windows PC.
After that, everything happens on the phone.

Steps checked against the SideStore documentation (docs.sidestore.io) in
December 2026. If a screen looks different, those pages are the reference.

## What you need

- A 64-bit Windows 10 or 11 PC. Windows on ARM is not supported.
- Your iPhone with iOS 16 or newer (Nightfab needs iOS 16), and its USB cable.
- A free Apple Account. It can be your normal one or a separate one made for
  sideloading.
- Wi-Fi. SideStore does not work over mobile data.

## 1. First installation (about 20 minutes)

### On the PC

1. Install **iTunes**, from the Microsoft Store or from
   <https://www.apple.com/itunes/download/win64>.
2. Download and install **iloader**:
   <https://github.com/nab138/iloader/releases/latest/download/iloader-windows-x64.msi>
3. Plug in the iPhone. Unlock it and tap **Trust** when it asks about the PC.
4. Open iloader and sign in with your Apple Account. Be careful with upper and
   lower case.
5. Choose your iPhone and click **Install SideStore (Stable)**.

### On the iPhone

1. Set up the **SideStore VPN**. SideStore talks to your iPhone through a small
   VPN that stays inside the phone: its address is `127.0.0.1`, so none of your
   traffic leaves the phone.
   - Install **WireGuard** from the App Store (made by WireGuard LLC).
   - In Safari on the iPhone, download SideStore's config file:
     <https://github.com/SideStore/SideStore/releases/download/0.3.1/SideStore.conf>
   - In WireGuard, tap **+** > **Create from file or archive**, choose
     `SideStore.conf`, and tap **Allow** when iOS asks to add a VPN
     configuration.

   > SideStore's guide recommends an app called LocalDevVPN for this step. In
   > December 2026 it is no longer in the App Store (checked in 7 countries,
   > France and the US included). SideStore's
   > documentation still describes WireGuard as an older alternative, and the
   > versions it lists include the current stable SideStore (0.6.4). If
   > LocalDevVPN comes back, either one is fine.
2. Trust your own developer profile: **Settings > General > VPN & Device
   Management**. Under "Developer App", choose your Apple Account, then tap
   **Trust** and **Trust** again.
3. Turn on Developer Mode: **Settings > Privacy & Security**, scroll to the
   bottom, then **Developer Mode** > on. The phone restarts. Confirm after it
   restarts.
4. Open **WireGuard** and switch the **SideStore** tunnel on.
5. Open **SideStore** and sign in with the same Apple Account.
6. In **My Apps**, tap the **7 DAYS** button next to SideStore to finish setup.
   If it asks to create or revoke a certificate, say yes.

> **Tailscale:** iOS runs only one VPN at a time. Before installing,
> updating or refreshing anything in SideStore, switch Tailscale off and switch
> the **SideStore** tunnel on in WireGuard. When it's done, do the reverse.
> From here on, "turn on the SideStore VPN" means that.

### Add the Nightfab source and install the game

On the iPhone, open this link in Safari. It opens SideStore and adds the Nightfab
source:

```
sidestore://source?url=https://raw.githubusercontent.com/0xheimdall0/nightfab/main/altstore/source.json
```

If the link doesn't open SideStore, add this source address by hand in
SideStore's **Sources** screen:

```
https://raw.githubusercontent.com/0xheimdall0/nightfab/main/altstore/source.json
```

Then, with the SideStore VPN on, open Nightfab in that source and install it.

You can also install from a file. Download `Nightfab.ipa` from the latest
release (<https://github.com/0xheimdall0/nightfab/releases/latest>) on the
phone, then in SideStore's **My Apps** tap **+** and pick the file.

## 2. Updating Nightfab

When a new version is out, SideStore shows an update for Nightfab. Turn on
the SideStore VPN and tap the update button. Your save is kept: every version uses the
same app identifier (`dev.heimdall.nightfab`).

**Don't delete Nightfab to update it.** Deleting the app deletes its save. To be
safe, export your save first (Settings > Export save, from milestone 2 on).

## 3. The 7-day refresh

A free Apple Account signs apps for **7 days**. Before that runs out, the app
must be refreshed:

- SideStore tries to refresh in the background on its own.
- To refresh by hand, turn on the SideStore VPN (on Wi-Fi), open SideStore > **My
  Apps**, and tap the days counter next to Nightfab and next to SideStore.
- An easy habit: refresh once a week, for example every Sunday.

Free accounts are limited to **3 sideloaded apps at once (SideStore counts as
one)** and **10 different apps per week**. Updating Nightfab does not use a
new slot.

## 4. If the app has expired

If Nightfab no longer opens, its 7 days ran out. **Don't delete it.** Your
save stays on the phone.

1. Turn on the SideStore VPN, on Wi-Fi.
2. Open SideStore > **My Apps** and tap the counter next to Nightfab to refresh
   it.
3. If SideStore says it cannot find the signing certificate, long-press Nightfab
   in SideStore and choose **reinstall** > **from source**.

If **SideStore itself** has expired and won't open, do the "On the PC" part of
step 1 again: iloader, **Install SideStore (Stable)**. Your other apps and their
saves stay on the phone. Then refresh Nightfab as above.

If SideStore complains about the "pairing file", plug the phone into the PC,
open iloader, click **Manage Pairing File**, then **Place** next to SideStore.

## Privacy

Your Apple Account is typed only into iloader and SideStore, on your own
devices. The Nightfab repository contains no Apple ID, certificate or token.
The game makes no network requests.
