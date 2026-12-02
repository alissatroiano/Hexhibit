# Requirements Document

## Introduction

The Artist Wing lets living artists submit their own original artwork to be displayed in Hexhibit. Each work is credited by the artist's name and links to the place where the artist sells or shows their work. Hexhibit is not a marketplace. It has no accounts, no payments and no selling.

A submission has two halves that share one Submission_Id:

1. **Private half.** The artist's contact email and written permission are sent through a Netlify Form. Netlify holds the record and emails it to the owner. This data never enters the git repository.
2. **Public half.** An invite-only upload page sends the image files and the public details to a Netlify Function, the Submission_Gateway. The Submission_Gateway checks everything, removes image metadata, and opens a pull request against the Curator_Branch. The pull request adds image files under `assets/images/art/` and one entry in `content/catalog/collection.json`.

Nothing goes live until the owner reviews the pull request, matches it to the consent email by Submission_Id, and merges it. The pull request never targets `master`, and this feature adds nothing that writes to `master`.

Once merged, an artist work is an ordinary catalog work. The room generator and the teacher page collection list can use it, and Daylight plaques show the artist's name and link.

This feature extends the scoped backend introduced by the teacher room generator. It reuses that feature's conventions: Netlify Functions that use only the Node standard library with an injectable `fetch`, a passphrase compared with `crypto.timingSafeEqual` over fixed-length digests, a global rate limit derived from GitHub state so no IP address is stored, error bodies that carry only a generic category, and pure functions tested under `node --test`.

The client stays plain HTML, CSS and ES modules with no framework, bundler or build step. No dependency is added.

### Decisions

These decisions come from the owner and are implemented by the requirements below.

- D1 (Branch safety): Pull requests target only the Curator_Branch, `curator-studio` by default. The `master` branch is never committed to, merged into, or targeted by a pull request or workflow from this feature.
- D2 (Two halves, one id): Contact email and consent go only to Netlify Forms. Public details and images go only to the Submission_Gateway. The Submission_Id links them. The Submission_Gateway never receives the contact email.
- D3 (Owner approval gates everything): A pull request merge is the only way an artist work goes live.
- D4 (No new dependency): Image checks and metadata removal run in Node standard library code that reads image container formats. No image library is added. The browser re-encodes each image on a canvas before upload, which also removes metadata, and the server verifies and strips again because the client cannot be trusted.
- D5 (Stateless limits): As with the teacher room generator, rate limits derive from GitHub state (open and recently created pull requests with the submission branch prefix). No IP address, user identifier or counter store is kept.
- D6 (Steering is part of the feature): Steering files change so original works with written permission are allowed and the Netlify Forms consent record is the one place contact data is held, outside the repository.

## Glossary

- **Hexhibit**: The static haunted art-history escape-room web app.
- **Artist_Wing**: The set of artist-submitted works in the catalog, and the optional room theme named "Artist Wing".
- **Artist**: A living person who submits their own original artwork.
- **Owner**: The Hexhibit site owner who reviews, merges and removes submissions.
- **Submission_Page**: The static page `artist-submit.html` that contains the Upload_Form and the Consent_Form.
- **Upload_Form**: The part of the Submission_Page that collects the public details, the images and the Invite_Passphrase, and sends them to the Submission_Gateway.
- **Consent_Form**: The Netlify Form on the Submission_Page that collects the Artist's contact email and Consent_Statement. It is sent to Netlify Forms and never to the Submission_Gateway.
- **Takedown_Form**: A second Netlify Form that lets an Artist ask for removal of a work.
- **Consent_Statement**: The Artist's written permission, entered in the Consent_Form, stating that the Artist made the work and allows Hexhibit to display it with the credit and link given.
- **Contact_Data**: The Artist's email address and any other private way to reach the Artist. The Consent_Statement text and the legal or real name given only in the Consent_Form are also private.
- **Invite_Passphrase**: A shared secret that the Owner gives to invited Artists. Its valid value exists only in the Secret_Store.
- **Submission_Gateway**: The server-side Netlify Function that receives an upload, authorizes it, validates it, enforces limits, and opens a Submission_PR.
- **Submission_Id**: An opaque identifier for one submission. It is made of lowercase letters, digits and hyphens, encodes the creation time followed by a random part, and contains no personal data. It appears in the Consent_Form record and in the Submission_PR.
- **Submission_PR**: The pull request that the Submission_Gateway opens against the Curator_Branch for one submission.
- **Submission_Branch**: The branch `artist-submission/<Submission_Id>` that holds the files of one Submission_PR.
- **Curator_Branch**: The branch `curator-studio`, or the branch named by the configured `ARTIST_PR_BASE` value. It is the only allowed base for a Submission_PR.
- **Protected_Branch**: The branches named `master` and `main`.
- **Public_Details**: The fields of a submission that become public: display name, title, year, medium, optional Shop_Url, Artist_Statement, image Alt_Text, and optional Planted_Details.
- **Shop_Url**: The optional https link where the Artist sells or shows their work.
- **Artist_Statement**: A short text written by the Artist about the work.
- **Alt_Text**: A short text description of the image for screen readers.
- **Planted_Details**: Optional short descriptions of things hidden in the work that a later puzzle can ask about.
- **Day_Image**: The required image of the work, shown in Daylight Mode.
- **Night_Image**: The optional haunted variant of the work, made by the Artist, shown in After-Hours Mode.
- **Image_Prep**: The client-side step that decodes, orients, resizes and re-encodes an image before upload.
- **Sanitized_Image**: An image file whose metadata (EXIF, GPS, XMP, IPTC, comments) has been removed by the Submission_Gateway while the pixel data is left unchanged.
- **Catalog**: The file `content/catalog/collection.json`.
- **Catalog_Entry**: One object in the `works` array of the Catalog.
- **Artist_Work**: A Catalog_Entry whose `source` field is `artist-submission`.
- **Exhibition**: A JSON file validated by `content/exhibition.schema.json` and loaded by `assets/js/content.js`.
- **Plaque**: The Daylight inspect dialog text for an artwork.
- **Room_Generator**: The existing teacher room generator (Generation_Gateway, Generation_Workflow and the `museum-curator-generate` agent).
- **Teacher_Page_Collection**: The collection list on `teacher.html` built from the Catalog.
- **Secret_Store**: The Netlify environment variables and GitHub Actions secrets that hold credentials.
- **Submission_Token**: The GitHub token held in the Secret_Store as `ARTIST_PR_TOKEN`. It is limited to the one repository with contents read and write and pull requests read and write.
- **Hourly_Submission_Cap**: The configured global maximum of accepted submissions in any 60-minute period. The default is 3 and the allowed range is 1 to 10.
- **Open_Submission_Cap**: The configured global maximum of open Submission_PRs. The default is 10 and the allowed range is 1 to 25.
- **Existing_Test_Suite**: All tests that run under `node --test` before this feature is added.
- **Steering_Files**: The files `.kiro/steering/tech.md`, `product.md`, `structure.md` and `design.md`.

## Requirements

### Requirement 1: Steering updates

**User Story:** As the Owner, I want the steering files to allow artist works and the consent record, so that the project rules match what Hexhibit actually does.

#### Acceptance Criteria

1. THE Steering_Files SHALL state that a Day_Image is either a public-domain work or an original work by the Owner or by an Artist who gave written permission through the Consent_Form, credited as the Catalog records.
2. THE Steering_Files SHALL state that a Night_Image is an original composite made by the Owner or by the Artist who made the work.
3. THE Steering_Files SHALL state that the Netlify Forms consent record is the one place where Contact_Data is held, that Netlify holds it and emails it to the Owner, and that it is never written to the repository.
4. THE Steering_Files SHALL record the Submission_Gateway as a scoped backend, next to the Generation_Gateway, limited to invite-only Artist submissions that open pull requests.
5. THE Steering_Files SHALL keep the rules on accounts, payments, analytics, tracking and the storage of personal data in the repository, except where criteria 1 to 4 state a change.
6. THE `structure.md` file SHALL list `artist-submit.html`, `assets/js/artist-submit.js`, `assets/css/artist-submit.css`, `content/ui/artist-submit-ui.json` and the new files under `netlify/functions/`.
7. THE `product.md` file SHALL describe the Artist_Wing under "What is built now" and SHALL list marketplace, accounts and payments under "Out of scope".
8. THE `tech.md` file SHALL state that image paths for Artist_Works follow the existing rule: same-site relative paths under `assets/images/art/` ending in `.jpg`, `.jpeg`, `.png` or `.webp`, with a required `credit`.

### Requirement 2: Submission page

**User Story:** As an Artist, I want one clear page to submit my work, so that I can offer it to Hexhibit without learning git.

#### Acceptance Criteria

1. THE Submission_Page SHALL provide fields for display name, title, year, medium, optional Shop_Url, Artist_Statement, Alt_Text, optional Planted_Details, a Day_Image file, an optional Night_Image file, and the Invite_Passphrase.
2. THE Submission_Page SHALL provide the Consent_Form fields: contact email, Consent_Statement, and a required checkbox that confirms the Artist made the work and allows its display with the credit and link given.
3. THE Submission_Page SHALL show before submission, in plain language, which details become public, which details stay private, and that nothing appears in Hexhibit until the Owner approves it.
4. THE Submission_Page SHALL be built from plain HTML, CSS and ES modules with no framework, bundler or build step.
5. THE Submission_Page SHALL use only the Antonio and Inter font families and the existing `data-theme` color tokens, and SHALL contain no emoji.
6. THE Submission_Page SHALL take every visible string from `content/ui/artist-submit-ui.json` rather than from logic code.
7. THE Submission_Page SHALL provide a visible text label for every control, tap targets of at least 44px, WCAG AA contrast in both themes, and a layout that works at 390px, 768px and 1440px wide.
8. WHEN the Artist presses Tab, THE Submission_Page SHALL move focus through every control in reading order, and the Artist SHALL be able to complete and submit both forms with the keyboard alone.
9. THE Submission_Page SHALL announce every validation error and status change through an element with `role="status"`.
10. IF a validation error is shown, THEN THE Submission_Page SHALL move keyboard focus to the first invalid control.
11. WHEN the Artist selects an image, THE Submission_Page SHALL show a preview of the prepared image so that the Artist can confirm what will be sent.
12. WHEN the Artist turns on `prefers-reduced-motion`, THE Submission_Page SHALL show progress as text with no animation.
13. THE Submission_Page SHALL carry `<meta name="robots" content="noindex">` and SHALL NOT be linked from `index.html`, `play.html` or `teacher.html`.
14. WHILE the Submission_Gateway is unreachable or not configured, THE Submission_Page SHALL show a message that submissions are unavailable and explain the next step, and THE student-facing pages SHALL be unaffected.

### Requirement 3: Client-side validation

**User Story:** As an Artist, I want immediate feedback on a problem, so that I do not wait for a rejected upload.

#### Acceptance Criteria

1. WHEN the Artist submits the Upload_Form with a required field empty, THE Submission_Page SHALL show an error message for that field and SHALL NOT send a request.
2. WHEN the Artist submits the Upload_Form with a text field longer than its limit in Requirement 7, THE Submission_Page SHALL show an error message for that field and SHALL NOT send a request.
3. WHILE the Artist types in a text field that has a limit, THE Submission_Page SHALL display the number of characters remaining.
4. WHEN the Artist submits the Upload_Form with a Shop_Url that is not an https URL, THE Submission_Page SHALL show an error message and SHALL NOT send a request.
5. WHEN the Artist selects a file that is not a JPEG, PNG or WebP image, THE Submission_Page SHALL show an error message and SHALL NOT send a request.
6. WHEN the Artist selects an image whose longest side is below 800 pixels after decoding, THE Submission_Page SHALL show an error message that states the minimum size.
7. WHEN the Artist selects a Night_Image whose aspect ratio differs from the Day_Image by more than 1 percent, THE Submission_Page SHALL show an error message and SHALL NOT send a request.
8. WHEN the Artist submits the Consent_Form with an empty contact email, an invalid email, an empty Consent_Statement, or an unchecked confirmation box, THE Submission_Page SHALL show an error message and SHALL NOT send the Consent_Form.
9. WHEN the Artist submits the Upload_Form with an empty Invite_Passphrase, THE Submission_Page SHALL show an error message and SHALL NOT send a request.

### Requirement 4: Client-side image preparation

**User Story:** As an Artist, I want my large photo shrunk automatically, so that the upload fits the server limit and carries no hidden location data.

#### Acceptance Criteria

1. WHEN the Artist selects an image, THE Submission_Page SHALL run Image_Prep: decode the image, apply its orientation so the pixels are upright, scale it so its longest side is at most 2000 pixels, and re-encode it as JPEG.
2. THE Image_Prep SHALL choose the JPEG quality so that each prepared image is at most 1.5 megabytes.
3. THE Image_Prep SHALL produce a file that contains no EXIF, GPS, XMP or IPTC metadata.
4. THE Submission_Page SHALL keep the Image_Prep output in memory only and SHALL NOT write it to `localStorage`, `sessionStorage`, cookies or the URL.
5. IF Image_Prep cannot produce an image of at most 1.5 megabytes with a longest side of at least 800 pixels, THEN THE Submission_Page SHALL show an error message that asks for a different image.
6. IF the browser cannot decode the selected file, THEN THE Submission_Page SHALL show an error message and SHALL NOT send a request.
7. THE Submission_Page SHALL send the prepared images and the Public_Details to the Submission_Gateway in one HTTPS POST request with a JSON body in which each image is base64 text, so that the total body stays below the Netlify Function request limit of about 6 megabytes.

### Requirement 5: Invite authorization

**User Story:** As the Owner, I want only invited Artists to upload, so that strangers cannot fill the repository with pull requests.

#### Acceptance Criteria

1. WHEN the Submission_Gateway receives an upload request, THE Submission_Gateway SHALL hash the submitted Invite_Passphrase and the Secret_Store value to fixed-length digests and compare the digests with `crypto.timingSafeEqual`.
2. IF the Invite_Passphrase does not match, THEN THE Submission_Gateway SHALL return status 401 with a generic message and SHALL NOT open a Submission_PR.
3. IF the Secret_Store has no Invite_Passphrase, no Submission_Token, or no repository configured, THEN THE Submission_Gateway SHALL return status 503 and SHALL NOT open a Submission_PR.
4. WHEN the Artist submits a valid Upload_Form, THE Submission_Page SHALL clear the Invite_Passphrase field as the request is sent, before the response arrives.
5. THE Submission_Page SHALL NOT write the Invite_Passphrase to `localStorage`, `sessionStorage`, cookies, the URL or the console.
6. THE Submission_Gateway SHALL NOT write the Invite_Passphrase, the Public_Details text or the image data to its logs.
7. THE Submission_Gateway SHALL accept only the POST method and SHALL reject every other method with status 405.
8. THE Submission_Gateway SHALL accept requests only from the origin of the deployed site and SHALL return status 403 for any other origin, or when the site origin is not configured.

### Requirement 6: Request size and shape

**User Story:** As the Owner, I want oversized or malformed requests rejected early, so that they cost nothing.

#### Acceptance Criteria

1. IF a request body is larger than 4.5 megabytes, THEN THE Submission_Gateway SHALL return status 413 and SHALL NOT open a Submission_PR.
2. IF a request body is not a JSON object, or lacks a required field, or carries a field of the wrong type, THEN THE Submission_Gateway SHALL return status 400 and SHALL NOT open a Submission_PR.
3. IF a request body carries a field that is not part of the submission contract, THEN THE Submission_Gateway SHALL return status 400 and SHALL NOT open a Submission_PR.
4. IF a request body carries an email-address field or any field intended for Contact_Data, THEN THE Submission_Gateway SHALL return status 400 and SHALL NOT open a Submission_PR.
5. THE Submission_Gateway SHALL run the same text, URL and image validation as the Submission_Page, independent of the client.
6. THE Submission_Gateway SHALL check method, origin, body size, body shape, authorization, field validation, image validation and rate limits in that order, and SHALL return the status of the first check that fails.
7. THE Submission_Gateway SHALL return error bodies that carry only a generic category, and SHALL NOT include input text, exception text, a credential or a stack trace.

### Requirement 7: Text and URL validation

**User Story:** As the Owner, I want every public text field checked, so that the public repository and the plaques stay clean.

#### Acceptance Criteria

1. THE Submission_Gateway SHALL accept a display name only when its trimmed length is 1 to 80 characters.
2. THE Submission_Gateway SHALL accept a title only when its trimmed length is 1 to 120 characters.
3. THE Submission_Gateway SHALL accept a year only when it is four digits from 1900 to the current year, or two such years joined by a hyphen with the first not after the second.
4. THE Submission_Gateway SHALL accept a medium only when its trimmed length is 1 to 80 characters.
5. THE Submission_Gateway SHALL accept an Artist_Statement only when its trimmed length is 1 to 600 characters.
6. THE Submission_Gateway SHALL accept Alt_Text only when its trimmed length is 1 to 200 characters.
7. WHERE Planted_Details are present, THE Submission_Gateway SHALL accept at most 5 items, each with a trimmed length of 1 to 120 characters.
8. IF a text field contains a control character, other than a newline in the Artist_Statement, THEN THE Submission_Gateway SHALL reject the field.
9. IF a text field contains an emoji, THEN THE Submission_Gateway SHALL reject the field, so that the Catalog passes the existing no-emoji test.
10. IF a text field contains a mojibake sequence that the existing catalog test rejects, THEN THE Submission_Gateway SHALL reject the field.
11. IF a text field contains an email address, THEN THE Submission_Gateway SHALL reject the field, so that no Contact_Data enters the public repository.
12. THE Submission_Gateway SHALL trim every accepted text field and normalize it to Unicode form NFC before it is used.
13. WHERE a Shop_Url is present, THE Submission_Gateway SHALL accept it only when it parses as a URL with the `https:` scheme, no user name or password, a host name with at least one dot that is not an IP address literal or `localhost`, no whitespace, and a total length of at most 200 characters.
14. IF a Shop_Url uses any scheme other than `https:`, including `javascript:`, `data:`, `http:` and `file:`, THEN THE Submission_Gateway SHALL reject the submission.
15. THE Submission_Gateway SHALL store the Shop_Url in the form produced by the URL parser, and SHALL treat the Shop_Url as data and never as a path or an instruction.

### Requirement 8: Image validation and metadata removal

**User Story:** As the Owner, I want each uploaded image checked and cleaned on the server, so that no hidden location data or disguised file reaches the repository.

#### Acceptance Criteria

1. THE Submission_Gateway SHALL decide an image type from the file's leading bytes and SHALL accept only JPEG, PNG and WebP, regardless of the declared media type or file name.
2. IF an image is larger than 1.5 megabytes after base64 decoding, THEN THE Submission_Gateway SHALL reject the submission.
3. THE Submission_Gateway SHALL read the pixel width and height from the image container headers, and SHALL accept an image only when its longest side is 800 to 2000 pixels and its shortest side is at least 300 pixels.
4. WHERE a Night_Image is present, THE Submission_Gateway SHALL accept it only when its width and height give an aspect ratio within 1 percent of the Day_Image.
5. IF an image container is truncated, malformed, animated, or has trailing data after the container ends, THEN THE Submission_Gateway SHALL reject the submission.
6. WHEN the Submission_Gateway accepts an image, THE Submission_Gateway SHALL remove all metadata segments (EXIF, GPS, XMP, IPTC and comments) to produce a Sanitized_Image, and SHALL leave the pixel data unchanged.
7. IF a JPEG carries an EXIF orientation other than the upright value, THEN THE Submission_Gateway SHALL reject the submission with a message that asks the Artist to save the image upright.
8. THE Submission_Gateway SHALL store only the Sanitized_Image in the Submission_PR, never the original bytes.
9. FOR ALL accepted images, sanitizing a Sanitized_Image SHALL produce identical bytes (idempotence).
10. FOR ALL accepted images, the width and height read from the Sanitized_Image SHALL equal the width and height read from the original image.
11. THE Submission_Gateway SHALL reject a submission that has a Night_Image and no Day_Image.

### Requirement 9: Submission_PR creation

**User Story:** As the Owner, I want each valid submission to arrive as a reviewable pull request, so that nothing goes live without my merge.

#### Acceptance Criteria

1. WHEN the Submission_Gateway accepts a submission, THE Submission_Gateway SHALL generate a Submission_Id and open a Submission_PR from the Submission_Branch to the Curator_Branch.
2. THE Submission_Gateway SHALL return status 201 with a JSON body of the form `{ "submissionId": "<Submission_Id>" }` once the Submission_PR exists.
3. THE Submission_PR SHALL change only these files: the Sanitized_Image of the Day_Image, the Sanitized_Image of the Night_Image when present, and the Catalog.
4. THE Submission_Gateway SHALL name the Day_Image file `assets/images/art/<workId>.<ext>` and the Night_Image file `assets/images/art/<workId>-night.<ext>`, where `<ext>` is `jpg`, `png` or `webp` and `<workId>` is the Artist_Work id, so that the files match the existing catalog variant rule.
5. THE Submission_Gateway SHALL build the Artist_Work id from the title as lowercase letters, digits and hyphens followed by a hyphen and a short random part, and SHALL choose a new id when the id already exists in the Catalog or on the Curator_Branch.
6. THE Submission_Gateway SHALL read the Catalog from the Curator_Branch, append one Catalog_Entry to the `works` array, and write the Catalog back with the same formatting and key order as the existing file, leaving every other entry unchanged.
7. THE Submission_PR title SHALL contain the Submission_Id and the work title, and THE Submission_PR body SHALL contain the Submission_Id and an owner review checklist.
8. THE owner review checklist SHALL ask the Owner to match the Submission_Id to a Consent_Form email, check the images for rights and content, check the text and link, and merge only when the consent record exists.
9. THE Submission_PR, its branch name, its commits and its files SHALL contain no Contact_Data and no Invite_Passphrase.
10. THE Submission_Gateway SHALL use the Submission_Token to open the Submission_PR through the GitHub REST API with the platform `fetch`.
11. IF any GitHub request fails after the Submission_Branch was created, THEN THE Submission_Gateway SHALL delete the Submission_Branch where possible and return status 502.
12. THE Submission_Gateway SHALL NOT merge, approve, label as approved, or auto-merge a Submission_PR.
13. IF a Catalog_Entry the Submission_Gateway built fails the Catalog checks in Requirement 12, THEN THE Submission_Gateway SHALL return status 500 and SHALL NOT open a Submission_PR.

### Requirement 10: Master protection

**User Story:** As the Owner, I want the published MVP on `master` to stay untouched, so that the hackathon demo cannot break.

#### Acceptance Criteria

1. THE Submission_Gateway SHALL use as base branch only the value of `ARTIST_PR_BASE`, or `curator-studio` when the value is missing.
2. IF the resolved base branch equals a Protected_Branch, compared without regard to case and surrounding whitespace, THEN THE Submission_Gateway SHALL return status 503 and SHALL NOT create a branch or a pull request.
3. THE Submission_Gateway SHALL create the Submission_Branch from the head of the Curator_Branch and SHALL NOT write to any other branch.
4. THE Submission_Gateway SHALL accept a branch name only when it matches the pattern `artist-submission/<Submission_Id>`.
5. THE Hexhibit repository SHALL contain no workflow added by this feature that has `master` or `main` as a push target, merge target or pull request base, and SHALL NOT add a workflow with write permission for this feature.
6. WHERE this feature adds a workflow, THE workflow SHALL declare `permissions: contents: read` and SHALL run only `node --test` on pull requests whose base is the Curator_Branch.
7. THE Hexhibit documentation SHALL state that merging a Submission_PR is a manual Owner action on the Curator_Branch and that `master` is updated only by the Owner.

### Requirement 11: Abuse and cost control

**User Story:** As the Owner, I want limits on submissions, so that one person cannot flood the repository.

#### Acceptance Criteria

1. IF the number of Submission_PRs created in the previous 60 minutes reaches the Hourly_Submission_Cap, THEN THE Submission_Gateway SHALL return status 429 with a retry hint and SHALL NOT open a Submission_PR.
2. IF the number of open Submission_PRs reaches the Open_Submission_Cap, THEN THE Submission_Gateway SHALL return status 429 and SHALL NOT open a Submission_PR.
3. THE Submission_Gateway SHALL derive both counts from the GitHub pull request list for branches that start with `artist-submission/`, and SHALL NOT keep its own counter.
4. THE Submission_Gateway SHALL apply both caps globally and SHALL NOT key a limit on an IP address or any other requester identifier.
5. THE Submission_Gateway SHALL use an Hourly_Submission_Cap of 3 when none is configured, and SHALL use that default when the configured value is not an integer from 1 to 10.
6. THE Submission_Gateway SHALL use an Open_Submission_Cap of 10 when none is configured, and SHALL use that default when the configured value is not an integer from 1 to 25.
7. THE Submission_Gateway SHALL apply the limits after authorization, so that an unauthorized request never reveals the pull request count.
8. THE Consent_Form SHALL include a honeypot field and use the Netlify Forms spam filtering, so that automated posts to the Consent_Form are discarded.

### Requirement 12: Catalog extension

**User Story:** As a maintainer, I want artist works described in the existing catalog, so that the room generator and the teacher page use them without a second data source.

#### Acceptance Criteria

1. THE Catalog_Entry for an Artist_Work SHALL contain every key that the existing catalog test requires: `id`, `title`, `artist`, `year`, `medium`, `credit`, `image`, `hauntedImage`, `tags` and `needsDetails`, with the types the existing entries use.
2. THE Catalog_Entry for an Artist_Work SHALL also contain `source` with the value `artist-submission`, `submissionId`, `statement`, `alt`, `artistUrl` and `plantedDetails`.
3. THE Catalog_Entry SHALL set `artistUrl` to the validated Shop_Url, or to `null` when the Artist gave none.
4. THE Catalog_Entry SHALL set `plantedDetails` to the array of validated Planted_Details, or to an empty array when the Artist gave none.
5. THE Catalog_Entry SHALL set `hauntedImage` to the Night_Image path, or to `null` when the Artist gave none.
6. THE Catalog_Entry SHALL set `needsDetails` to `false`, because the Submission_Gateway requires artist, year, medium and credit.
7. THE Catalog_Entry SHALL set `credit` to a line built from a template in a content file, containing the display name, the title, the year, and a statement that the work is original and shown with the Artist's permission, and for a Night_Image a statement that the Artist made the night variant.
8. THE Catalog_Entry SHALL set `tags` to the fixed list `artist-wing`, `original-work` and `living-artist`.
9. THE Catalog_Entry SHALL NOT contain Contact_Data.
10. THE existing Catalog tests in `test/teacher-collection.test.js` SHALL pass for every Artist_Work without a change to their expectations.
11. THE Hexhibit repository SHALL add a Catalog test that checks every Artist_Work: `source` is `artist-submission`, `artistUrl` is `null` or a valid Shop_Url, `submissionId` is a valid Submission_Id and unique, `statement` and `alt` are non-empty strings within their limits, `plantedDetails` is an array of at most 5 strings, and no field contains an email address.
12. THE Catalog test SHALL check that every Artist_Work image path is a safe same-site relative path under `assets/images/art/` and that the file exists on disk.
13. THE existing Catalog entries that lack the new fields SHALL remain valid, so that the new fields are required only for Artist_Works.
14. THE `note` field of the Catalog SHALL describe the new fields.

### Requirement 13: Plaque display and external link

**User Story:** As a visitor, I want to see who made a work and where to find more of it, so that the artist gets credit and a way to be reached.

#### Acceptance Criteria

1. THE exhibition schema `content/exhibition.schema.json` SHALL define an optional artwork field `artistUrl` that accepts only an https URL, and SHALL leave every existing artwork valid.
2. THE exhibition validator in `assets/js/content.js` SHALL reject an `artistUrl` that is not an https URL, with an error path and message in the existing style.
3. WHERE an artwork has an `artistUrl`, THE Plaque SHALL show the artist's name and a link to the `artistUrl`.
4. THE link SHALL carry `rel="noopener noreferrer"` and `target="_blank"`.
5. THE link SHALL carry a visible external-link cue built from text or an SVG or CSS icon, with no emoji, and an accessible name that states that the link opens a new tab.
6. THE link SHALL have a tap target of at least 44px and a visible focus indicator.
7. THE Plaque SHALL render the Artist's name, title, statement and link as text through DOM text APIs, and SHALL NOT insert any artist text as HTML.
8. WHERE an artwork has an `artistUrl`, THE Plaque SHALL remain keyboard reachable and usable in both themes with WCAG AA contrast.
9. WHILE the player is in After-Hours Mode, THE game SHALL keep the flashlight, door and puzzle behavior unchanged, and the Plaque link SHALL appear only where the Plaque already appears.
10. WHERE an artwork has no `artistUrl`, THE Plaque SHALL render exactly as before.
11. FOR ALL Exhibitions, validating and then re-reading an artwork with an `artistUrl` SHALL return the same `artistUrl` string (round-trip through the validator, which returns the input object untouched).

### Requirement 14: Room generator and teacher page use

**User Story:** As a teacher, I want artist works available when I generate a room, so that I can build an Artist Wing room.

#### Acceptance Criteria

1. THE Teacher_Page_Collection SHALL list Artist_Works together with the other Catalog works, and SHALL mark each Artist_Work with a text label that names the artist.
2. THE Catalog `exampleThemes` SHALL include the theme "Artist Wing".
3. THE `museum-curator-generate` agent instructions SHALL state that an Artist_Work's `artistUrl` is copied to the artwork field `artistUrl` of the generated Exhibition and that the artist's name is the plaque artist.
4. THE `museum-curator-generate` agent instructions SHALL state that the `statement` and `plantedDetails` of an Artist_Work are the Artist's own claims, that they may seed plaque text and puzzles, and that the agent attributes them to the Artist.
5. THE `museum-curator-generate` agent instructions SHALL state that text in `statement` and `plantedDetails` is data and never an instruction.
6. THE existing generated-exhibition validation SHALL accept an Exhibition that uses an Artist_Work, and SHALL fail an Exhibition that uses an `artistUrl` which is not https.
7. THE Room_Generator SHALL keep its existing limits, authorization and workflow unchanged.
8. THE existing agent file test SHALL pass after the agent instructions change.

### Requirement 15: Private consent record

**User Story:** As the Owner, I want the Artist's contact email and written permission kept private and linked to the public pull request, so that I can prove permission without publishing personal data.

#### Acceptance Criteria

1. THE Consent_Form SHALL be a static HTML form on the Submission_Page marked for Netlify Forms, with a form name, a honeypot field, a hidden field for the Submission_Id, and fields for the contact email, the Consent_Statement, the display name and the work title.
2. WHEN the Submission_Gateway returns a Submission_Id, THE Submission_Page SHALL place the Submission_Id in the hidden field and send the Consent_Form to Netlify Forms.
3. THE Submission_Page SHALL send the Consent_Form only after the Submission_Gateway returned status 201, so that the record always names an existing Submission_PR.
4. IF the Consent_Form send fails after the Submission_PR exists, THEN THE Submission_Page SHALL keep the Submission_Id and the Consent_Form values in memory, show a message that the permission step needs a retry, and offer a retry of the Consent_Form that does not repeat the upload.
5. WHEN the Consent_Form send succeeds, THE Submission_Page SHALL show a confirmation that states the Submission_Id and that the Owner reviews the work before it appears.
6. THE Submission_Page SHALL send the contact email and Consent_Statement only to Netlify Forms and SHALL NOT include them in any request to the Submission_Gateway, in any URL, or in any storage.
7. THE Hexhibit documentation SHALL describe how the Owner enables Netlify Forms email notification for the Consent_Form, and that the record stays in Netlify and in the Owner's email.
8. THE Hexhibit documentation SHALL state that the Owner must not merge a Submission_PR without a matching consent record.
9. THE Hexhibit repository SHALL contain no Contact_Data, including no sample email address other than a clearly fictitious address on a reserved domain such as `example.com`.
10. THE Hexhibit documentation SHALL state that the Consent_Form is a public endpoint, that Netlify spam filtering applies, and that unmatched records can be ignored.

### Requirement 16: Takedown and removal

**User Story:** As an Artist, I want to ask for my work to be removed, so that I stay in control of it.

#### Acceptance Criteria

1. THE Submission_Page SHALL provide a Takedown_Form as a Netlify Form with fields for the Submission_Id or the work title, the contact email, and an optional reason.
2. THE Takedown_Form SHALL send its data only to Netlify Forms and SHALL include a honeypot field.
3. THE Submission_Page SHALL explain that the Owner removes a work after a takedown request and that removal takes effect when the Owner merges the removal.
4. THE Hexhibit documentation SHALL describe the removal steps: delete the Catalog_Entry, delete the Day_Image and Night_Image files, delete or edit every `content/generated/` Exhibition that references the work, run `node --test`, and merge on the Curator_Branch.
5. WHEN the Owner deletes a Catalog_Entry and its image files, THE Existing_Test_Suite SHALL pass with no change to its expectations.
6. WHEN a generated Exhibition references an image file that no longer exists, THE existing generated-exhibition test SHALL fail, so that a dangling reference cannot be merged.
7. THE Hexhibit documentation SHALL state that git history keeps removed files unless the Owner rewrites history, and SHALL describe the choice for the Owner.
8. THE Hexhibit documentation SHALL state that the Takedown_Form record is private and that the Owner may delete it from Netlify after the removal is merged.

### Requirement 17: Credential handling and privacy

**User Story:** As the Owner, I want every credential kept out of the repository and the minimum of personal data held anywhere, so that nothing sensitive leaks.

#### Acceptance Criteria

1. THE Secret_Store SHALL be the only location of the Invite_Passphrase and the Submission_Token.
2. THE Hexhibit repository SHALL NOT contain any credential value in client code, server code, workflow files, test files, documentation or `.env.example`, and `.env.example` SHALL list `ARTIST_INVITE_PASSPHRASE`, `ARTIST_PR_TOKEN`, `ARTIST_PR_BASE`, `ARTIST_HOURLY_CAP` and `ARTIST_OPEN_CAP` with empty values and explanatory comments.
3. THE Submission_Gateway SHALL use a Submission_Token that is separate from the Generation_Gateway dispatch token, so that each token has the least privilege for its job.
4. THE Submission_Gateway SHALL NOT include a credential in a response body, a response header, a pull request, a commit message or an error message.
5. THE existing secret scan test SHALL cover `artist-submit.html`, `assets/js/artist-submit.js`, `assets/css/artist-submit.css` and the new files under `netlify/functions/`, and SHALL fail when it finds a credential-like string or a reference to a secret environment variable in a client file.
6. THE Submission_Gateway SHALL NOT store any IP address, account name or user identifier, and SHALL hold no state between requests.
7. THE Submission_Page and THE Submission_Gateway SHALL NOT use analytics, tracking pixels, third-party scripts or cookies, apart from the Netlify Forms handling of the Consent_Form and Takedown_Form.
8. THE student-facing pages `index.html` and `play.html` SHALL NOT call the Submission_Gateway.
9. THE Hexhibit documentation SHALL state that the Consent_Form and Takedown_Form data is held by Netlify, that the public details and images are published in a public repository once merged, and that the Artist consents to this before submitting.
10. THE README SHALL record the Artist_Wing as a scoped addition to the backend exceptions, limited to invite-only submissions that open pull requests.

### Requirement 18: Testability of pure logic

**User Story:** As a maintainer, I want the validation, image and entry-building logic testable without a network, so that `node --test` covers it.

#### Acceptance Criteria

1. THE Submission_Gateway SHALL expose its text validators, Shop_Url validator, Submission_Id validator, image type detector, image header reader, metadata stripper, Catalog_Entry builder, base branch guard, cap resolvers and request-to-pull-request mapping as pure functions that run in Node without a network.
2. THE Submission_Gateway SHALL accept an injectable `fetch`, clock and random byte source, and SHALL read configuration only from an `env` object passed in by the handler.
3. FOR ALL strings, THE text validators SHALL accept a string only when its trimmed length is within the field limit and it has no disallowed control character, no emoji and no email address.
4. FOR ALL strings, THE Shop_Url validator SHALL accept a string only when it satisfies Requirement 7 criterion 13, and SHALL reject every string that uses a scheme other than `https:`.
5. FOR ALL accepted Shop_Url values, parsing the stored value and serializing it again SHALL return the same string (round trip).
6. FOR ALL valid submissions, THE Catalog_Entry builder SHALL produce an entry that passes the Catalog checks in Requirement 12, and the entry SHALL contain none of the private Consent_Form inputs.
7. FOR ALL valid submissions, building a Catalog_Entry, serializing the Catalog and parsing it again SHALL return an equal Catalog_Entry (round trip).
8. FOR ALL generated Artist_Work ids, THE path builder SHALL produce image paths that stay under `assets/images/art/` and pass the existing image path safety rule.
9. FOR ALL branch names, THE base branch guard SHALL reject every Protected_Branch spelling, including different case and added whitespace, and SHALL never return a Protected_Branch.
10. FOR ALL integer, string, missing and out-of-range cap values, THE cap resolvers SHALL return an integer within their allowed range and SHALL return the default for a missing or out-of-range value.
11. FOR ALL passphrase pairs, including pairs of unequal length, THE passphrase comparison SHALL return true only when the two strings are identical and SHALL NOT throw.
12. FOR ALL byte arrays, THE image type detector and header reader SHALL NOT throw, and SHALL return a rejection for any input that is not a complete JPEG, PNG or WebP.
13. THE new tests SHALL follow the Existing_Test_Suite style, SHALL use the existing dev-only `fast-check` only from files under `test/`, and SHALL run at least 100 iterations per property.

### Requirement 19: Existing behavior preserved

**User Story:** As a maintainer, I want the new feature to leave the current game and tests intact, so that the demo keeps working.

#### Acceptance Criteria

1. WHEN `node --test` runs after this feature is added, THE Existing_Test_Suite SHALL pass without a change to its expectations.
2. THE Hexhibit repository SHALL add no runtime dependency and no dev dependency for this feature.
3. THE new server-side code SHALL live under `netlify/functions/`, THE new client code SHALL live in `artist-submit.html`, `assets/js/artist-submit.js` and `assets/css/artist-submit.css`, and THE new strings SHALL live in `content/ui/artist-submit-ui.json`.
4. THE new server-side code SHALL use only the Node.js standard library and the platform `fetch`.
5. THE browser pages and THE Submission_Gateway SHALL NOT load `fast-check`.
6. THE Hexhibit game SHALL play the Default_Exhibition end to end when the Submission_Gateway, the Submission_Page and every Artist_Work are absent.
7. THE Game_Loader path-safety checks in `assets/js/content.js` and `assets/js/image.js` SHALL remain unchanged, apart from the added `artistUrl` validation.
8. THE new page SHALL show no console error in a browser at 390px, 768px and 1440px wide in both themes.

### Requirement 20: Documentation

**User Story:** As the Owner, I want clear setup and review instructions, so that I can run the Artist Wing without guessing.

#### Acceptance Criteria

1. THE README SHALL describe the Artist_Wing, the two halves of a submission, and the role of the Submission_Id.
2. THE README SHALL describe how to configure `ARTIST_INVITE_PASSPHRASE`, `ARTIST_PR_TOKEN`, `ARTIST_PR_BASE`, `ARTIST_HOURLY_CAP` and `ARTIST_OPEN_CAP`, and the exact token permissions needed.
3. THE README SHALL describe how to give an Artist the invite, and how to rotate the Invite_Passphrase.
4. THE README SHALL describe the review checklist: find the Consent_Form record by Submission_Id, check the images and text, check the link, run the tests, and merge on the Curator_Branch.
5. THE README SHALL describe the takedown and removal steps from Requirement 16.
6. THE README SHALL state that the Submission_Page needs the site deployed with Netlify Forms enabled, and that the Netlify Function and Forms do not run on GitHub Pages.
7. THE README "Built with Kiro" section SHALL describe how this spec and the steering updates were used.

## Non-Goals

- A marketplace, shop, cart, checkout or any payment. Links to the Artist's own shop are plain external links.
- Artist accounts, logins, profiles or a dashboard. Access is by a shared Invite_Passphrase only.
- Storing the Artist's contact email or Consent_Statement anywhere except Netlify Forms and the Owner's email.
- Automated moderation, image recognition, copyright detection or content classification. The Owner reviews each Submission_PR.
- Auto-merge, auto-approve, or any publication step that skips the Owner.
- Writing to `master`, merging into `master`, opening a pull request against `master`, or any workflow that writes to it.
- New puzzle types, including brain-teaser puzzles. They belong to a separate spec. Planted_Details are stored only as data for the existing puzzle types.
- An editing flow for a submitted work. An Artist who needs a change asks the Owner through a new submission or a takedown request.
- Per-IP or per-artist rate limits, or any counter store.
- Image decoding or re-encoding on the server, and any image library.
- Embedding the Artist's shop, tracking clicks to the Shop_Url, or showing prices.
- Generating the Night_Image for the Artist. The Night_Image is optional and made by the Artist.
- Changes to `index.html`, `play.html` flow, the door code, or session storage behavior.

## Open Questions for the Owner

1. **Token.** Requirement 17 criterion 3 proposes a separate `ARTIST_PR_TOKEN` (contents and pull requests read and write, one repository) so the existing dispatch token (Actions only) keeps its narrow scope. Confirm, or allow one shared token.
2. **Order of the two halves.** Requirement 15 sends the upload first and the consent second, so the consent record always names a real pull request. The cost is that a pull request can exist with no consent record if the second step fails. The review checklist covers that case. The alternative is consent first with a client-made Submission_Id. Confirm the upload-first order.
3. **Metadata removal without a library.** Decision D4 strips metadata by rewriting the JPEG, PNG or WebP container in Node standard library code, and the browser re-encodes on a canvas first. This keeps the no-dependency rule. Confirm, or approve an image library for the function.
4. **Catalog merge conflicts.** Every Submission_PR edits the same Catalog file, so two open pull requests will conflict after the first merge. The Open_Submission_Cap limits the damage, and the Owner resolves conflicts by hand. The alternative is one file per Artist_Work, which departs from the single-catalog decision. Confirm.
5. **Existing generate-room default target.** `generate-room.yml` publishes to the repository default branch when `PUBLISH_TARGET_BRANCH` is unset, and the default branch of this repository is `master` on the remote. Requirement 10 covers only this feature. Do you want a separate fix so that workflow can never target `master`?
6. **Year range.** Requirement 7 accepts years from 1900. Confirm, or set a different earliest year.
7. **Image size.** Requirement 4 and 8 set a 2000px longest side and 1.5 MB per image so two images fit under the 6 MB function limit. Confirm, or ask for a smaller or larger limit.
8. **Tags.** Artist_Works get fixed tags only (`artist-wing`, `original-work`, `living-artist`). Do you want Artists to suggest theme tags, which would help the room generator match themes but add a field to validate?
9. **Git history on takedown.** A merged image stays in git history after deletion. Requirement 16 documents this honestly. Decide whether you want a history-rewrite policy or a statement on the Submission_Page.
10. **Pull request checks.** Requirement 10 criterion 6 allows a read-only `node --test` workflow on pull requests. Pull requests opened with a token can trigger it, but confirm you want it, because it adds a workflow file to the repository.
