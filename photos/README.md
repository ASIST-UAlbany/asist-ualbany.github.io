# Event photos

Every photo in this folder shows up in the carousel on the **Gallery** page of the website, newest album first.
Each folder is one album, and its name sets the date and title shown under the photo:

`2026-03-06 Python Workshop`

## Albums come from MyInvolvement automatically

Once a day, the website copies every **public** photo album from the chapter's
[MyInvolvement gallery](https://www.myinvolvement.org/organization/AssociationofInformationScienceandTechnology/gallery)
into this folder and updates the site. To add photos, just upload an album on MyInvolvement.

- **Put the event date in the album title**, like `Python Workshop 03/06/2026`. Without it, the upload date is used instead.
- To update right away instead of waiting for the next day, open the **Actions** tab on GitHub, choose **Deploy site**, then **Run workflow**.
- If MyInvolvement is down, nothing here changes and the site keeps showing the photos it already has.

Each synced folder has a hidden `.myinvolvement.json` file that links it to its album. Leave it in place.

- **Fix a name or date:** rename the folder. The sync keeps your new name.
- **Hide one photo:** delete the file here. The sync will not bring it back.
- **Remove a whole album:** make it private or delete it on MyInvolvement. Deleting only the folder here does not work, because the next sync downloads it again.

## Add an album by hand

Albums that are not on MyInvolvement can be uploaded straight here. The sync leaves them alone.

1. On your computer, put the photos in a folder named like the example above: the date as year-month-day (`YYYY-MM-DD`), a space, then the event name. Avoid `/`, `:`, `#`, `?` and `%` in the name.
2. Keep photos around 1200 pixels wide. Large phone photos slow the page down.
3. On GitHub, open this `photos` folder, click **Add file**, then **Upload files**, drag the folder in, and click **Commit changes**.

Accepted formats: **JPG, PNG** (also WEBP and GIF). iPhone **HEIC** photos will not show up; export them as JPG first.
