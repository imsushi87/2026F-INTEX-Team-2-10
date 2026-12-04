-- =====================================================================
-- SRCA database: POPULATE script (lookup values + sample data)
-- Run AFTER srca_create.sql, in the same database.
-- Repeatable: it empties every SRCA table first, then reloads.
-- Plain PostgreSQL (13+), so it also runs on AWS RDS.
-- =====================================================================

SET client_encoding = 'UTF8';  -- some names use accents (Café)
BEGIN;

-- Empty all tables and reset ID counters
TRUNCATE TABLE DONORUPDATESOURCE, DONORUPDATE, MILESTONE, APPLICATIONSCORE, RUBRICCRITERION, APPLICATION, TEAM, OPENPROBLEM, SPENDING, DOCUMENT, PAGECONTENT, AUDITLOG, STORYCONSENT, STORYPHOTO, STORY, PHOTOCONSENT, ENTRYPHOTO, PHOTO, ENTRYMETRIC, EXCHANGERATE, FIELDENTRY, DONATION, NOTE, STATUSHISTORY, EMAILLOG, INQUIRYSUPPORT, INQUIRYPILLAR, INQUIRY, STAFFUSER, BOARDMEMBER, METRICTYPE, VOLUNTEERHOURS, BUSINESS, PROJECT, LOCATION, PROVINCE, PILLAR, VOLUNTEERSKILL, VOLUNTEER, NEWSLETTERSUBSCRIBER, ORGANIZATION, CONTACT, SKILL, APPLICATIONSTATUS, DOCUMENTTYPE, DONATIONMETHOD, BUSINESSSTAGE, PROJECTSTATUS, REVIEWSTATUS, ENTRYTYPE, STAFFROLE, ORGTYPE, INQUIRYSTATUS, USSTATE, COUNTRY, GIVINGRANGE, SUPPORTTYPE, INQUIRYTYPE RESTART IDENTITY CASCADE;

-- INQUIRYTYPE (6 rows)
INSERT INTO INQUIRYTYPE (InquiryTypeID, InquiryType) VALUES
    (1, 'Donor'),
    (2, 'Funder'),
    (3, 'University'),
    (4, 'Business'),
    (5, 'Volunteer/mentor'),
    (6, 'Other');

-- SUPPORTTYPE (5 rows)
INSERT INTO SUPPORTTYPE (SupportTypeID, SupportType) VALUES
    (1, 'Funding'),
    (2, 'Student projects'),
    (3, 'Mentoring'),
    (4, 'Expertise'),
    (5, 'In-kind');

-- GIVINGRANGE (4 rows)
INSERT INTO GIVINGRANGE (GivingRangeID, GivingRange) VALUES
    (1, 'Under $1,000'),
    (2, '$1,000 - $4,999'),
    (3, '$5,000 - $24,999'),
    (4, '$25,000+');

-- COUNTRY (7 rows)
INSERT INTO COUNTRY (CountryID, Country) VALUES
    (1, 'United States'),
    (2, 'Australia'),
    (3, 'Solomon Islands'),
    (4, 'Other'),
    (5, 'New Zealand'),
    (6, 'Canada'),
    (7, 'United Kingdom');

-- USSTATE (51 rows)
INSERT INTO USSTATE (StateID, State) VALUES
    (1, 'Utah'),
    (2, 'Idaho'),
    (3, 'Arizona'),
    (4, 'Alabama'),
    (5, 'Alaska'),
    (6, 'Arkansas'),
    (7, 'California'),
    (8, 'Colorado'),
    (9, 'Connecticut'),
    (10, 'Delaware'),
    (11, 'District of Columbia'),
    (12, 'Florida'),
    (13, 'Georgia'),
    (14, 'Hawaii'),
    (15, 'Illinois'),
    (16, 'Indiana'),
    (17, 'Iowa'),
    (18, 'Kansas'),
    (19, 'Kentucky'),
    (20, 'Louisiana'),
    (21, 'Maine'),
    (22, 'Maryland'),
    (23, 'Massachusetts'),
    (24, 'Michigan'),
    (25, 'Minnesota'),
    (26, 'Mississippi'),
    (27, 'Missouri'),
    (28, 'Montana'),
    (29, 'Nebraska'),
    (30, 'Nevada'),
    (31, 'New Hampshire'),
    (32, 'New Jersey'),
    (33, 'New Mexico'),
    (34, 'New York'),
    (35, 'North Carolina'),
    (36, 'North Dakota'),
    (37, 'Ohio'),
    (38, 'Oklahoma'),
    (39, 'Oregon'),
    (40, 'Pennsylvania'),
    (41, 'Rhode Island'),
    (42, 'South Carolina'),
    (43, 'South Dakota'),
    (44, 'Tennessee'),
    (45, 'Texas'),
    (46, 'Vermont'),
    (47, 'Virginia'),
    (48, 'Washington'),
    (49, 'West Virginia'),
    (50, 'Wisconsin'),
    (51, 'Wyoming');

-- INQUIRYSTATUS (5 rows)
INSERT INTO INQUIRYSTATUS (InquiryStatusID, InquiryStatus) VALUES
    (1, 'New'),
    (2, 'Contacted'),
    (3, 'In conversation'),
    (4, 'Partner/Donor'),
    (5, 'Closed');

-- ORGTYPE (6 rows)
INSERT INTO ORGTYPE (OrgTypeID, OrgType) VALUES
    (1, 'University'),
    (2, 'Business'),
    (3, 'Foundation'),
    (4, 'NGO'),
    (5, 'Church'),
    (6, 'Government');

-- STAFFROLE (3 rows)
INSERT INTO STAFFROLE (RoleID, Role) VALUES
    (1, 'Admin'),
    (2, 'Editor'),
    (3, 'Viewer');

-- ENTRYTYPE (4 rows)
INSERT INTO ENTRYTYPE (EntryTypeID, EntryType) VALUES
    (1, 'Visit'),
    (2, 'People served'),
    (3, 'Business metrics'),
    (4, 'Story');

-- REVIEWSTATUS (3 rows)
INSERT INTO REVIEWSTATUS (ReviewStatusID, ReviewStatus) VALUES
    (1, 'Pending'),
    (2, 'Approved'),
    (3, 'Rejected');

-- PROJECTSTATUS (3 rows)
INSERT INTO PROJECTSTATUS (ProjectStatusID, ProjectStatus) VALUES
    (1, 'Planned'),
    (2, 'Active'),
    (3, 'Completed');

-- BUSINESSSTAGE (4 rows)
INSERT INTO BUSINESSSTAGE (BusinessStageID, BusinessStage) VALUES
    (1, 'Pilot'),
    (2, 'Growing'),
    (3, 'Break-even'),
    (4, 'Self-sustaining');

-- DONATIONMETHOD (4 rows)
INSERT INTO DONATIONMETHOD (DonationMethodID, Method) VALUES
    (1, 'Credit card'),
    (2, 'Bank transfer'),
    (3, 'Check'),
    (4, 'Cash');

-- DOCUMENTTYPE (3 rows)
INSERT INTO DOCUMENTTYPE (DocumentTypeID, DocumentType) VALUES
    (1, 'Annual report'),
    (2, 'Governance'),
    (3, 'Legal');

-- APPLICATIONSTATUS (4 rows)
INSERT INTO APPLICATIONSTATUS (ApplicationStatusID, ApplicationStatus) VALUES
    (1, 'Submitted'),
    (2, 'Under review'),
    (3, 'Approved'),
    (4, 'Rejected');

-- SKILL (6 rows)
INSERT INTO SKILL (SkillID, Skill) VALUES
    (1, 'Accounting'),
    (2, 'Business mentoring'),
    (3, 'Carpentry'),
    (4, 'Data analysis'),
    (5, 'Information systems'),
    (6, 'Teaching');

-- CONTACT (8 rows)
INSERT INTO CONTACT (ContactID, Email, ContactFirst, ContactLast, Phone, RelatedPersonFirst, RelatedPersonLast, Relationship) VALUES
    (1, 'mjensen@email.com', 'Mark', 'Jensen', '801-555-0142', 'Susan', 'Jensen', 'Spouse'),
    (2, 'anguyen@byu.edu', 'Alisha', 'Nguyen', '801-555-0199', NULL, NULL, NULL),
    (3, 'triley@pacificsupply.com', 'Tom', 'Riley', '+61 2 5550 1188', NULL, NULL, NULL),
    (4, 'win@spam.biz', 'Free', 'Prizes', NULL, NULL, NULL, NULL),
    (5, 'jholt@orchardcharities.org', 'Jane', 'Holt', NULL, NULL, NULL, NULL),
    (6, 'lbennett@email.com', 'Laura', 'Bennett', NULL, NULL, NULL, NULL),
    (7, 'stori@email.com', 'Sam', 'Toritelia', '+677 555 0123', NULL, NULL, NULL),
    (8, 'alopez@email.com', 'Ana', 'Lopez', NULL, NULL, NULL, NULL);

-- ORGANIZATION (4 rows)
INSERT INTO ORGANIZATION (OrgID, OrgName, OrgTypeID, OrgWebsite, ShowOnPartnerList, PartnerSince) VALUES
    (1, 'Brigham Young University', 1, 'byu.edu', TRUE, '2026-11-18'),
    (2, 'Pacific Supply Co.', 2, 'pacificsupply.com', FALSE, NULL),
    (3, 'Orchard Charities', 3, NULL, FALSE, NULL),
    (4, 'Utah State University', 1, NULL, FALSE, NULL);

-- NEWSLETTERSUBSCRIBER (4 rows)
INSERT INTO NEWSLETTERSUBSCRIBER (SubscriberID, ContactID, SubscribedDate, UnsubscribedDate, SourcePage) VALUES
    (1, 1, '2026-11-02', NULL, '/get-involved/donors'),
    (2, 6, '2026-11-08', NULL, '/home'),
    (3, 3, '2026-11-14', '2026-11-27', '/get-involved/businesses'),
    (4, 8, '2026-11-21', NULL, '/our-work/education');

-- VOLUNTEER (3 rows)
INSERT INTO VOLUNTEER (VolunteerID, ContactID, Availability, StartDate, Active) VALUES
    (1, 1, 'Weekday evenings (US time), remote', '2026-11-26', TRUE),
    (2, 2, 'Fridays, remote', '2026-11-18', TRUE),
    (3, 7, 'Weekends, Honiara', '2026-09-01', FALSE);

-- VOLUNTEERSKILL (6 rows)
INSERT INTO VOLUNTEERSKILL (VolunteerSkillID, VolunteerID, SkillID) VALUES
    (1, 1, 2),
    (2, 1, 1),
    (3, 2, 5),
    (4, 2, 4),
    (5, 2, 6),
    (6, 3, 3);

-- PILLAR (3 rows)
INSERT INTO PILLAR (PillarID, Pillar, PillarDescription, PillarGoals) VALUES
    (1, 'Clean water & shelter', 'WASH stations, home repairs and food support for families in need.', 'Safe water and sanitation for 1,000 people by 2028'),
    (2, 'Job creation', 'SRCA-owned businesses that give local members a first job.', 'Create 50 local jobs through SRCA businesses by 2028'),
    (3, 'Education', 'School fees, uniforms, books and mentoring so children stay in school.', 'Keep 1,000 children in school each year');

-- PROVINCE (3 rows)
INSERT INTO PROVINCE (ProvinceID, Province) VALUES
    (1, 'Guadalcanal'),
    (2, 'Malaita'),
    (3, 'Makira-Ulawa');

-- LOCATION (5 rows)
INSERT INTO LOCATION (LocationID, Location, ProvinceID) VALUES
    (1, 'White River', 1),
    (2, 'Point Cruz', 1),
    (3, 'Auki', 2),
    (4, 'Tenaru', 1),
    (5, 'Kirakira', 3);

-- PROJECT (3 rows)
INSERT INTO PROJECT (ProjectID, ProjectName, Description, PillarID, LocationID, ProjectStatusID, StartDate, EndDate) VALUES
    (1, 'Honiara WASH Stations', 'Water tanks, toilets, showers and sinks at members'' homes', 1, 1, 2, '2026-01-15', NULL),
    (2, 'Auki School Fees Program', 'School fees, uniforms and supplies for Auki families', 3, 3, 2, '2025-02-01', NULL),
    (3, 'Cyclone Home Reinforcement', 'Repairing and reinforcing homes for widows, the elderly and single parents', 1, 5, 2, '2026-08-01', NULL);

-- BUSINESS (2 rows)
INSERT INTO BUSINESS (BusinessID, BusinessName, Description, LocationID, BusinessStageID, StartDate, EndDate) VALUES
    (1, 'Rise Café & Shave Ice', 'SRCA-owned café and shave ice shop run by the women''s team', 2, 1, '2026-10-01', '2027-03-31'),
    (2, 'Rise Farms', 'Chickens, pigs and crops sold at local markets', 4, 1, '2026-10-15', '2027-04-15');

-- VOLUNTEERHOURS (4 rows)
INSERT INTO VOLUNTEERHOURS (VolunteerHoursID, VolunteerID, HoursDate, Hours, ProjectID, BusinessID, HoursDescription) VALUES
    (1, 1, '2026-11-28', 2.0, NULL, 1, 'Pricing review'),
    (2, 2, '2026-11-20', 3.0, NULL, 2, 'Inventory spreadsheet'),
    (3, 2, '2026-11-27', 1.5, NULL, NULL, 'Staff training'),
    (4, 3, '2026-10-04', 6.0, 3, NULL, 'Roof repair');

-- METRICTYPE (5 rows)
INSERT INTO METRICTYPE (MetricTypeID, MetricType, Unit) VALUES
    (1, 'People served', 'people'),
    (2, 'Students served', 'students'),
    (3, 'Employees', 'people'),
    (4, 'Hours', 'hours'),
    (5, 'Monthly revenue', 'SBD');

-- BOARDMEMBER (3 rows)
INSERT INTO BOARDMEMBER (BoardMemberID, MemberFirst, MemberLast, Title, Bio, Photo, DisplayOrder) VALUES
    (1, 'Corey', 'Lindley', 'Co-founder and funder', 'Former CFO of Nu Skin Enterprises and CFO and CEO of doTERRA International.', '/img/photos/founders-800.webp', 1),
    (2, 'Janis', 'Lindley', 'Co-founder and funder', 'Founder and supporter of several charities, including Bridle Up Hope Mapleton.', '/img/photos/founders-800.webp', 2),
    (3, 'Emily', 'Carter', 'Board Secretary', 'Manages donor relations from the US.', 'ecarter.jpg', 3);

-- STAFFUSER (5 rows)
INSERT INTO STAFFUSER (StaffID, Email, StaffFirst, StaffLast, RoleID, PasswordHash, CanSubmitFieldEntries, MFAEnabled, MFASecret, Active, LastLogin, PublicContact, PublicTitle, BoardMemberID) VALUES
    (1, 'gtuhaika@srca.org', 'Grace', 'Tuhaika', 1, '$2b$12$Xa9...', TRUE, TRUE, 'JBSW...1A', TRUE, '2026-11-30 08:10', TRUE, 'Executive Director', NULL),
    (2, 'ecarter@srca.org', 'Emily', 'Carter', 2, '$2b$12$Q2m...', FALSE, TRUE, 'JBSW...7C', TRUE, '2026-11-29 19:30', TRUE, 'Donor Relations (US)', 3),
    (3, 'dfiu@srca.org', 'Daniel', 'Fiu', 2, '$2b$12$Lp4...', FALSE, TRUE, 'JBSW...3D', TRUE, '2026-11-28 11:00', FALSE, NULL, NULL),
    (4, 'rkwaiga@srca.org', 'Ruth', 'Kwaiga', 3, '$2b$12$Zt8...', TRUE, TRUE, 'JBSW...9K', TRUE, '2026-11-21 09:00', FALSE, NULL, NULL),
    (5, 'psade@srca.org', 'Peter', 'Sade', 3, '$2b$12$Ke1...', TRUE, TRUE, 'JBSW...5M', TRUE, '2026-11-22 16:30', FALSE, NULL, NULL);

-- INQUIRY (5 rows)
-- Seed inquiries start unarchived (ArchivedAt defaults to NULL).
INSERT INTO INQUIRY (InquiryID, ContactID, SubmittedDateTime, InquiryTypeID, InquiryStatusID, OwnerStaffID, OrgID, Role, CountryID, StateID, GivingRangeID, Program, Message, NewsletterOptIn, ConsentToContact, SourcePage, SpamFlag, FirstResponseDate, AISuggestedTypeID, AISuggestedPillarID, AILikelyValue, AISuggestedOwnerStaffID, AIOverridden, OverriddenByStaffID, AIDraftReply, ReplySentDate, ReplySentByStaffID) VALUES
    (1, 1, '2026-11-02 14:12', 1, 4, 2, NULL, NULL, 1, 1, 2, NULL, 'We''d like to sponsor school fees for a few children.', TRUE, TRUE, '/get-involved/donors', FALSE, '2026-11-03', 1, 3, 'High', 2, FALSE, NULL, 'Hi Mark, thank you for reaching out...', '2026-11-03', 2),
    (2, 2, '2026-11-10 09:40', 3, 3, 2, 1, 'Professor', 1, 1, NULL, 'Information Systems', 'Our students could help plan the café pilot.', FALSE, TRUE, '/get-involved/universities', FALSE, '2026-11-12', 3, 2, 'Medium', 1, TRUE, 1, 'Dear Dr. Nguyen, thank you for your interest...', '2026-11-12', 2),
    (3, 3, '2026-11-14 16:05', 4, 2, 3, 2, 'Operations Manager', 2, NULL, NULL, NULL, 'We can donate refrigeration equipment for the café.', TRUE, TRUE, '/get-involved/businesses', FALSE, '2026-11-20', 4, 2, 'Medium', 3, FALSE, NULL, 'Hi Tom, thank you for the generous offer...', '2026-11-20', 3),
    (4, 1, '2026-11-25 11:30', 1, 1, 2, NULL, NULL, 1, 1, 2, NULL, 'Could I also mentor someone starting a business?', TRUE, TRUE, '/our-work/job-creation', FALSE, NULL, 5, 2, 'Medium', 2, FALSE, NULL, 'Hi Mark, we''d love your help as a mentor...', NULL, NULL),
    (5, 4, '2026-11-28 03:17', 6, 5, NULL, NULL, NULL, 4, NULL, NULL, NULL, 'Click here to claim your prize!!!', FALSE, TRUE, '/contact', TRUE, NULL, 6, 3, 'Low', NULL, FALSE, NULL, NULL, NULL, NULL);

-- INQUIRYPILLAR (6 rows)
INSERT INTO INQUIRYPILLAR (InquiryPillarID, InquiryID, PillarID) VALUES
    (1, 1, 3),
    (2, 1, 1),
    (3, 2, 2),
    (4, 3, 2),
    (5, 4, 2),
    (6, 5, 3);

-- INQUIRYSUPPORT (8 rows)
INSERT INTO INQUIRYSUPPORT (InquirySupportID, InquiryID, SupportTypeID) VALUES
    (1, 1, 1),
    (2, 2, 2),
    (3, 2, 3),
    (4, 3, 5),
    (5, 3, 4),
    (6, 4, 1),
    (7, 4, 3),
    (8, 5, 1);

-- EMAILLOG (11 rows)
INSERT INTO EMAILLOG (EmailLogID, InquiryID, EmailType, EmailSentDate) VALUES
    (1, 1, 'Auto-reply', '2026-11-02'),
    (2, 1, 'Owner notification', '2026-11-02'),
    (3, 1, 'Reply', '2026-11-03'),
    (4, 2, 'Auto-reply', '2026-11-10'),
    (5, 2, 'Owner notification', '2026-11-10'),
    (6, 2, 'Reply', '2026-11-12'),
    (7, 3, 'Auto-reply', '2026-11-14'),
    (8, 3, 'Owner notification', '2026-11-14'),
    (9, 3, 'Reply', '2026-11-20'),
    (10, 4, 'Auto-reply', '2026-11-25'),
    (11, 4, 'Owner notification', '2026-11-25');

-- STATUSHISTORY (11 rows)
INSERT INTO STATUSHISTORY (StatusHistoryID, InquiryID, InquiryStatusID, HistoryDate, ChangedByStaffID) VALUES
    (1, 1, 1, '2026-11-02', NULL),
    (2, 1, 2, '2026-11-03', 2),
    (3, 1, 4, '2026-11-20', 2),
    (4, 2, 1, '2026-11-10', NULL),
    (5, 2, 2, '2026-11-12', 2),
    (6, 2, 3, '2026-11-18', 2),
    (7, 3, 1, '2026-11-14', NULL),
    (8, 3, 2, '2026-11-20', 3),
    (9, 4, 1, '2026-11-25', NULL),
    (10, 5, 1, '2026-11-28', NULL),
    (11, 5, 5, '2026-11-28', 3);

-- NOTE (4 rows)
INSERT INTO NOTE (NoteID, InquiryID, NoteDate, AuthorStaffID, NoteText) VALUES
    (1, 1, '2026-11-03', 2, 'Called Mark, wants to fund 5 students'),
    (2, 1, '2026-11-20', 2, 'First gift received'),
    (3, 2, '2026-11-12', 2, 'Intro call set for 11/18'),
    (4, 3, '2026-11-20', 3, 'Asked for equipment list');

-- DONATION (4 rows)
INSERT INTO DONATION (DonationID, ContactID, OrgID, AmountUSD, DateReceived, DonationMethodID, Frequency, ReceiptSentDate, RecordedByStaffID, Note) VALUES
    (1, 1, NULL, 2500, '2026-11-20', 1, NULL, '2026-11-20', 2, 'Covers fees for 5 students'),
    (2, 1, NULL, 100, '2026-11-30', 1, 'Monthly', '2026-11-30', 2, NULL),
    (3, 5, 3, 50000, '2026-10-01', 2, NULL, '2026-10-02', 1, 'Q4 operating grant'),
    (4, 6, NULL, 75, '2026-11-15', 3, NULL, '2026-11-18', 3, NULL);

-- FIELDENTRY (4 rows)
INSERT INTO FIELDENTRY (FieldEntryID, DeviceEntryID, EntryDate, RecordedByStaffID, ProjectID, BusinessID, EntryTypeID, Latitude, Longitude, Note, ReviewStatusID, ReviewedByStaffID, ReviewedDate, RejectionReason, CreatedOnDevice, SyncedAt, Version) VALUES
    (1, 'A7F3-0001', '2026-11-18', 4, 1, NULL, 1, -9.428, 159.931, 'Installed tank and sink at the Tome family home.', 2, 3, '2026-11-19', NULL, '2026-11-18 10:42', '2026-11-18 17:05', 1),
    (2, 'B2C9-0014', '2026-11-20', 5, NULL, 1, 3, -9.431, 159.952, 'Strong week, new shave ice flavor.', 1, NULL, NULL, NULL, '2026-11-20 15:10', '2026-11-21 08:30', 2),
    (3, 'A7F3-0002', '2026-11-21', 4, 2, NULL, 2, -8.768, 160.703, 'Term 3 fees paid for 42 students.', 2, 2, '2026-11-22', NULL, '2026-11-21 09:15', '2026-11-23 12:00', 1),
    (4, 'B2C9-0015', '2026-11-22', 5, NULL, 2, 3, -9.417, 160.082, 'Day-old chicks arrived late.', 3, 3, '2026-11-23', 'Revenue looks off; please re-check.', '2026-11-22 16:40', '2026-11-22 18:02', 1);

-- EXCHANGERATE (2 rows)
INSERT INTO EXCHANGERATE (ExchangeRateID, EffectiveDate, SBDPerUSD, EnteredByStaffID) VALUES
    (1, '2026-09-01', 8.45, 1),
    (2, '2026-11-01', 8.4, 2);

-- ENTRYMETRIC (8 rows)
INSERT INTO ENTRYMETRIC (EntryMetricID, FieldEntryID, MetricTypeID, MetricValue) VALUES
    (1, 1, 1, 6.0),
    (2, 2, 3, 4.0),
    (3, 2, 4, 120.0),
    (4, 2, 5, 3200.0),
    (5, 3, 2, 42.0),
    (6, 4, 3, 3.0),
    (7, 4, 4, 90.0),
    (8, 4, 5, 850.0);

-- PHOTO (5 rows)
INSERT INTO PHOTO (PhotoID, PhotoFile, PhotoCaption, PhotoAltText, PhotoThumbnail, UploadStatus, UploadDate, UploadedByStaffID) VALUES
    (1, 'tome_tank.jpg', 'New water tank', 'Family standing by a new water tank', 'thumbs/tome_tank.jpg', 'Uploaded', '2026-11-18', 4),
    (2, 'tome_sink.jpg', 'New sink', 'Hands washing at a sink', 'thumbs/tome_sink.jpg', 'Uploaded', '2026-11-18', 4),
    (3, 'cafe_counter.jpg', 'Café team at counter', 'Four staff behind a café counter', 'thumbs/cafe_counter.jpg', 'Pending', NULL, NULL),
    (4, 'farm_chicks.jpg', 'New chicks', 'Chicks in a wooden pen', 'thumbs/farm_chicks.jpg', 'Uploaded', '2026-11-22', 5),
    (5, 'cafe_sign.jpg', 'Café sign', 'Painted Rise Café sign', 'thumbs/cafe_sign.jpg', 'Uploaded', '2026-11-25', 2);

-- ENTRYPHOTO (4 rows)
INSERT INTO ENTRYPHOTO (EntryPhotoID, FieldEntryID, PhotoID, PhotoNum) VALUES
    (1, 1, 1, 1),
    (2, 1, 2, 2),
    (3, 2, 3, 1),
    (4, 4, 4, 1);

-- PHOTOCONSENT (4 rows)
INSERT INTO PHOTOCONSENT (PhotoConsentID, PhotoID, ConsentFirst, ConsentLast, IsMinor, GuardianFirst, GuardianLast, ConsentDate, ConsentMethod, Withdrawn, WithdrawnDate, WithdrawnByStaffID) VALUES
    (1, 1, 'John', 'Tome', FALSE, NULL, NULL, '2026-11-18', 'Verbal', FALSE, NULL, NULL),
    (2, 1, 'Mary', 'Tome', TRUE, 'John', 'Tome', '2026-11-18', 'Verbal', TRUE, '2026-11-25', 1),
    (3, 3, 'Lily', 'Pitu', FALSE, NULL, NULL, '2026-11-20', 'Written', FALSE, NULL, NULL),
    (4, 3, 'Ben', 'Ramo', FALSE, NULL, NULL, '2026-11-20', 'Written', FALSE, NULL, NULL);

-- STORY (3 rows)
INSERT INTO STORY (StoryID, StoryTitle, StoryBody, ProjectID, BusinessID, FieldEntryID, StoryStatus, PublishedDate, WrittenByStaffID) VALUES
    (1, 'A café built by women', 'The women''s team opened Honiara''s newest shave ice stand...', NULL, 1, NULL, 'Published', '2026-11-26', 2),
    (2, 'Clean water for the Tome family', 'A new tank means Mary no longer walks an hour for water...', 1, NULL, NULL, 'Withdrawn', '2026-11-20', 3),
    (3, 'Lily''s first job', 'I can now pay my brother''s school fees.', NULL, 1, 2, 'Draft', NULL, 5);

-- STORYPHOTO (3 rows)
INSERT INTO STORYPHOTO (StoryPhotoID, StoryID, PhotoID) VALUES
    (1, 1, 3),
    (2, 1, 5),
    (3, 2, 1);

-- STORYCONSENT (5 rows)
INSERT INTO STORYCONSENT (StoryConsentID, StoryID, ConsentFirst, ConsentLast, IsMinor, GuardianFirst, GuardianLast, ConsentDate, ConsentMethod, Withdrawn, WithdrawnDate, WithdrawnByStaffID) VALUES
    (1, 1, 'Lily', 'Pitu', FALSE, NULL, NULL, '2026-11-20', 'Written', FALSE, NULL, NULL),
    (2, 1, 'Ben', 'Ramo', FALSE, NULL, NULL, '2026-11-20', 'Written', FALSE, NULL, NULL),
    (3, 2, 'John', 'Tome', FALSE, NULL, NULL, '2026-11-18', 'Verbal', FALSE, NULL, NULL),
    (4, 2, 'Mary', 'Tome', TRUE, 'John', 'Tome', '2026-11-18', 'Verbal', TRUE, '2026-11-25', 1),
    (5, 3, 'Lily', 'Pitu', FALSE, NULL, NULL, '2026-11-20', 'Written', FALSE, NULL, NULL);

-- AUDITLOG (8 rows)
INSERT INTO AUDITLOG (AuditLogID, StaffID, AuditDateTime, AuditAction, AuditTable, AuditRecord) VALUES
    (1, 1, '2026-11-30 08:12', 'Export', 'Contacts', NULL),
    (2, 1, '2026-11-29 14:00', 'Update', 'Staff User', 'Peter Sade'),
    (3, 2, '2026-11-29 19:35', 'Publish', 'Page Content', 'About - History'),
    (4, 2, '2026-11-22 10:01', 'Approve', 'Field Entry', 'A7F3-0002'),
    (5, 3, '2026-11-23 09:00', 'Reject', 'Field Entry', 'B2C9-0015'),
    (6, 3, '2026-11-19 13:20', 'Approve', 'Field Entry', 'A7F3-0001'),
    (7, 4, '2026-11-21 09:15', 'Create', 'Field Entry', 'A7F3-0002'),
    (8, 5, '2026-11-22 16:40', 'Create', 'Field Entry', 'B2C9-0015');

-- PAGECONTENT (3 rows)
INSERT INTO PAGECONTENT (PageContentID, Page, Section, Version, Content, Status, EditedByStaffID, EditedDate, PublishedByStaffID, PublishedDate) VALUES
    (1, 'About', 'History', 1, 'SRCA was founded in 2025 by a couple serving a mission...', 'Published', 2, '2026-11-10', 1, '2026-11-11'),
    (2, 'About', 'History', 2, 'SRCA was founded in 2025 by Corey and Janis Lindley during an 18-month mission in the Solomon Islands.', 'Published', 2, '2026-11-29', 2, '2026-11-29'),
    (3, 'Home', 'Mission', 1, 'Uplift families in the Solomon Islands by bridging the gap...', 'Draft', 3, '2026-11-30', NULL, NULL);

-- DOCUMENT (3 rows)
INSERT INTO DOCUMENT (DocumentID, DocumentTitle, Year, DocumentTypeID, File, PublishedDate, PublishedByStaffID) VALUES
    (1, '2025 Annual Report', 2025, 1, 'srca_2025_annual_report.pdf', '2026-03-01', 1),
    (2, 'Articles of Incorporation', 2025, 2, 'srca_articles.pdf', '2026-03-01', 1),
    (3, 'Conflict of Interest Policy', 2026, 2, 'srca_coi_policy.pdf', '2026-06-15', 2);

-- SPENDING (3 rows)
INSERT INTO SPENDING (SpendingID, DocumentID, SpendingCategory, SpendingAmountUSD) VALUES
    (1, 1, 'Programs', 410000),
    (2, 1, 'Operations', 60000),
    (3, 1, 'Fundraising', 30000);

-- OPENPROBLEM (2 rows)
INSERT INTO OPENPROBLEM (ProblemID, ProblemTitle, ProblemDescription, ProjectID, BusinessID, FundingAvailable, ProblemStatus, PostedDate) VALUES
    (1, 'Café inventory system', 'Track stock and sales on a cheap phone.', NULL, 1, 3000, 'Assigned', '2026-09-01'),
    (2, 'Water tank sensor', 'Low-cost sensor to report tank levels.', 1, NULL, 5000, 'Open', '2026-11-15');

-- TEAM (2 rows)
INSERT INTO TEAM (TeamID, TeamName, UniversityOrgID, Program, TeamLeadFirst, TeamLeadLast, TeamLeadEmail, TeamSize) VALUES
    (1, 'Team Kava', 1, 'Information Systems', 'Josh', 'Allen', 'jallen@byu.edu', 4),
    (2, 'Data Divers', 4, 'Data Analytics', 'Mia', 'Chen', 'mchen@usu.edu', 3);

-- APPLICATION (3 rows)
INSERT INTO APPLICATION (ApplicationID, ProblemID, TeamID, Proposal, SubmittedDate, ApplicationStatusID) VALUES
    (1, 1, 1, 'Offline-first PWA for stock counts...', '2026-09-20', 3),
    (2, 1, 2, 'Spreadsheet-based stock tracker...', '2026-09-22', 4),
    (3, 2, 1, 'Solar sensor that texts tank levels...', '2026-11-25', 2);

-- RUBRICCRITERION (2 rows)
INSERT INTO RUBRICCRITERION (CriterionID, Criterion, MaxPoints) VALUES
    (1, 'Impact', 20),
    (2, 'Feasibility', 20);

-- APPLICATIONSCORE (6 rows)
INSERT INTO APPLICATIONSCORE (ScoreID, ApplicationID, CriterionID, ReviewerStaffID, Score) VALUES
    (1, 1, 1, 1, 18),
    (2, 1, 2, 1, 15),
    (3, 1, 1, 2, 17),
    (4, 2, 1, 1, 12),
    (5, 2, 2, 1, 14),
    (6, 3, 1, 2, 16);

-- MILESTONE (2 rows)
INSERT INTO MILESTONE (MilestoneID, ApplicationID, MilestoneNum, MilestoneDescription, MilestoneDueDate, MilestoneAmount, FundingReleasedDate, ReleasedByStaffID, ReportDate, ReportText, ReportFile) VALUES
    (1, 1, 1, 'Prototype', '2026-10-15', 1000, '2026-10-20', 1, '2026-10-14', 'Prototype demo video and notes', 'team_kava_m1.pdf'),
    (2, 1, 2, 'Pilot in café', '2026-12-15', 2000, NULL, NULL, NULL, NULL, NULL);

-- DONORUPDATE (2 rows)
INSERT INTO DONORUPDATE (DonorUpdateID, PeriodStart, PeriodEnd, DraftText, Status, ApprovedByStaffID, ApprovedDate) VALUES
    (1, '2026-11-01', '2026-11-30', 'This month 6 people gained clean water and 42 students had fees paid...', 'Approved', 1, '2026-11-30'),
    (2, '2026-12-01', '2026-12-31', 'Draft not written yet.', 'Draft', NULL, NULL);

-- DONORUPDATESOURCE (2 rows)
INSERT INTO DONORUPDATESOURCE (DonorUpdateSourceID, DonorUpdateID, FieldEntryID) VALUES
    (1, 1, 1),
    (2, 1, 3);

-- Move each ID counter past the rows inserted above, so new rows get the next number
SELECT setval(pg_get_serial_sequence('inquirytype', 'inquirytypeid'), COALESCE(MAX(InquiryTypeID), 1), MAX(InquiryTypeID) IS NOT NULL) FROM INQUIRYTYPE;
SELECT setval(pg_get_serial_sequence('supporttype', 'supporttypeid'), COALESCE(MAX(SupportTypeID), 1), MAX(SupportTypeID) IS NOT NULL) FROM SUPPORTTYPE;
SELECT setval(pg_get_serial_sequence('givingrange', 'givingrangeid'), COALESCE(MAX(GivingRangeID), 1), MAX(GivingRangeID) IS NOT NULL) FROM GIVINGRANGE;
SELECT setval(pg_get_serial_sequence('country', 'countryid'), COALESCE(MAX(CountryID), 1), MAX(CountryID) IS NOT NULL) FROM COUNTRY;
SELECT setval(pg_get_serial_sequence('usstate', 'stateid'), COALESCE(MAX(StateID), 1), MAX(StateID) IS NOT NULL) FROM USSTATE;
SELECT setval(pg_get_serial_sequence('inquirystatus', 'inquirystatusid'), COALESCE(MAX(InquiryStatusID), 1), MAX(InquiryStatusID) IS NOT NULL) FROM INQUIRYSTATUS;
SELECT setval(pg_get_serial_sequence('orgtype', 'orgtypeid'), COALESCE(MAX(OrgTypeID), 1), MAX(OrgTypeID) IS NOT NULL) FROM ORGTYPE;
SELECT setval(pg_get_serial_sequence('staffrole', 'roleid'), COALESCE(MAX(RoleID), 1), MAX(RoleID) IS NOT NULL) FROM STAFFROLE;
SELECT setval(pg_get_serial_sequence('entrytype', 'entrytypeid'), COALESCE(MAX(EntryTypeID), 1), MAX(EntryTypeID) IS NOT NULL) FROM ENTRYTYPE;
SELECT setval(pg_get_serial_sequence('reviewstatus', 'reviewstatusid'), COALESCE(MAX(ReviewStatusID), 1), MAX(ReviewStatusID) IS NOT NULL) FROM REVIEWSTATUS;
SELECT setval(pg_get_serial_sequence('projectstatus', 'projectstatusid'), COALESCE(MAX(ProjectStatusID), 1), MAX(ProjectStatusID) IS NOT NULL) FROM PROJECTSTATUS;
SELECT setval(pg_get_serial_sequence('businessstage', 'businessstageid'), COALESCE(MAX(BusinessStageID), 1), MAX(BusinessStageID) IS NOT NULL) FROM BUSINESSSTAGE;
SELECT setval(pg_get_serial_sequence('donationmethod', 'donationmethodid'), COALESCE(MAX(DonationMethodID), 1), MAX(DonationMethodID) IS NOT NULL) FROM DONATIONMETHOD;
SELECT setval(pg_get_serial_sequence('documenttype', 'documenttypeid'), COALESCE(MAX(DocumentTypeID), 1), MAX(DocumentTypeID) IS NOT NULL) FROM DOCUMENTTYPE;
SELECT setval(pg_get_serial_sequence('applicationstatus', 'applicationstatusid'), COALESCE(MAX(ApplicationStatusID), 1), MAX(ApplicationStatusID) IS NOT NULL) FROM APPLICATIONSTATUS;
SELECT setval(pg_get_serial_sequence('skill', 'skillid'), COALESCE(MAX(SkillID), 1), MAX(SkillID) IS NOT NULL) FROM SKILL;
SELECT setval(pg_get_serial_sequence('contact', 'contactid'), COALESCE(MAX(ContactID), 1), MAX(ContactID) IS NOT NULL) FROM CONTACT;
SELECT setval(pg_get_serial_sequence('organization', 'orgid'), COALESCE(MAX(OrgID), 1), MAX(OrgID) IS NOT NULL) FROM ORGANIZATION;
SELECT setval(pg_get_serial_sequence('newslettersubscriber', 'subscriberid'), COALESCE(MAX(SubscriberID), 1), MAX(SubscriberID) IS NOT NULL) FROM NEWSLETTERSUBSCRIBER;
SELECT setval(pg_get_serial_sequence('volunteer', 'volunteerid'), COALESCE(MAX(VolunteerID), 1), MAX(VolunteerID) IS NOT NULL) FROM VOLUNTEER;
SELECT setval(pg_get_serial_sequence('volunteerskill', 'volunteerskillid'), COALESCE(MAX(VolunteerSkillID), 1), MAX(VolunteerSkillID) IS NOT NULL) FROM VOLUNTEERSKILL;
SELECT setval(pg_get_serial_sequence('pillar', 'pillarid'), COALESCE(MAX(PillarID), 1), MAX(PillarID) IS NOT NULL) FROM PILLAR;
SELECT setval(pg_get_serial_sequence('province', 'provinceid'), COALESCE(MAX(ProvinceID), 1), MAX(ProvinceID) IS NOT NULL) FROM PROVINCE;
SELECT setval(pg_get_serial_sequence('location', 'locationid'), COALESCE(MAX(LocationID), 1), MAX(LocationID) IS NOT NULL) FROM LOCATION;
SELECT setval(pg_get_serial_sequence('project', 'projectid'), COALESCE(MAX(ProjectID), 1), MAX(ProjectID) IS NOT NULL) FROM PROJECT;
SELECT setval(pg_get_serial_sequence('business', 'businessid'), COALESCE(MAX(BusinessID), 1), MAX(BusinessID) IS NOT NULL) FROM BUSINESS;
SELECT setval(pg_get_serial_sequence('volunteerhours', 'volunteerhoursid'), COALESCE(MAX(VolunteerHoursID), 1), MAX(VolunteerHoursID) IS NOT NULL) FROM VOLUNTEERHOURS;
SELECT setval(pg_get_serial_sequence('metrictype', 'metrictypeid'), COALESCE(MAX(MetricTypeID), 1), MAX(MetricTypeID) IS NOT NULL) FROM METRICTYPE;
SELECT setval(pg_get_serial_sequence('boardmember', 'boardmemberid'), COALESCE(MAX(BoardMemberID), 1), MAX(BoardMemberID) IS NOT NULL) FROM BOARDMEMBER;
SELECT setval(pg_get_serial_sequence('staffuser', 'staffid'), COALESCE(MAX(StaffID), 1), MAX(StaffID) IS NOT NULL) FROM STAFFUSER;
SELECT setval(pg_get_serial_sequence('inquiry', 'inquiryid'), COALESCE(MAX(InquiryID), 1), MAX(InquiryID) IS NOT NULL) FROM INQUIRY;
SELECT setval(pg_get_serial_sequence('inquirypillar', 'inquirypillarid'), COALESCE(MAX(InquiryPillarID), 1), MAX(InquiryPillarID) IS NOT NULL) FROM INQUIRYPILLAR;
SELECT setval(pg_get_serial_sequence('inquirysupport', 'inquirysupportid'), COALESCE(MAX(InquirySupportID), 1), MAX(InquirySupportID) IS NOT NULL) FROM INQUIRYSUPPORT;
SELECT setval(pg_get_serial_sequence('emaillog', 'emaillogid'), COALESCE(MAX(EmailLogID), 1), MAX(EmailLogID) IS NOT NULL) FROM EMAILLOG;
SELECT setval(pg_get_serial_sequence('statushistory', 'statushistoryid'), COALESCE(MAX(StatusHistoryID), 1), MAX(StatusHistoryID) IS NOT NULL) FROM STATUSHISTORY;
SELECT setval(pg_get_serial_sequence('note', 'noteid'), COALESCE(MAX(NoteID), 1), MAX(NoteID) IS NOT NULL) FROM NOTE;
SELECT setval(pg_get_serial_sequence('donation', 'donationid'), COALESCE(MAX(DonationID), 1), MAX(DonationID) IS NOT NULL) FROM DONATION;
SELECT setval(pg_get_serial_sequence('fieldentry', 'fieldentryid'), COALESCE(MAX(FieldEntryID), 1), MAX(FieldEntryID) IS NOT NULL) FROM FIELDENTRY;
SELECT setval(pg_get_serial_sequence('exchangerate', 'exchangerateid'), COALESCE(MAX(ExchangeRateID), 1), MAX(ExchangeRateID) IS NOT NULL) FROM EXCHANGERATE;
SELECT setval(pg_get_serial_sequence('entrymetric', 'entrymetricid'), COALESCE(MAX(EntryMetricID), 1), MAX(EntryMetricID) IS NOT NULL) FROM ENTRYMETRIC;
SELECT setval(pg_get_serial_sequence('photo', 'photoid'), COALESCE(MAX(PhotoID), 1), MAX(PhotoID) IS NOT NULL) FROM PHOTO;
SELECT setval(pg_get_serial_sequence('entryphoto', 'entryphotoid'), COALESCE(MAX(EntryPhotoID), 1), MAX(EntryPhotoID) IS NOT NULL) FROM ENTRYPHOTO;
SELECT setval(pg_get_serial_sequence('photoconsent', 'photoconsentid'), COALESCE(MAX(PhotoConsentID), 1), MAX(PhotoConsentID) IS NOT NULL) FROM PHOTOCONSENT;
SELECT setval(pg_get_serial_sequence('story', 'storyid'), COALESCE(MAX(StoryID), 1), MAX(StoryID) IS NOT NULL) FROM STORY;
SELECT setval(pg_get_serial_sequence('storyphoto', 'storyphotoid'), COALESCE(MAX(StoryPhotoID), 1), MAX(StoryPhotoID) IS NOT NULL) FROM STORYPHOTO;
SELECT setval(pg_get_serial_sequence('storyconsent', 'storyconsentid'), COALESCE(MAX(StoryConsentID), 1), MAX(StoryConsentID) IS NOT NULL) FROM STORYCONSENT;
SELECT setval(pg_get_serial_sequence('auditlog', 'auditlogid'), COALESCE(MAX(AuditLogID), 1), MAX(AuditLogID) IS NOT NULL) FROM AUDITLOG;
SELECT setval(pg_get_serial_sequence('pagecontent', 'pagecontentid'), COALESCE(MAX(PageContentID), 1), MAX(PageContentID) IS NOT NULL) FROM PAGECONTENT;
SELECT setval(pg_get_serial_sequence('document', 'documentid'), COALESCE(MAX(DocumentID), 1), MAX(DocumentID) IS NOT NULL) FROM DOCUMENT;
SELECT setval(pg_get_serial_sequence('spending', 'spendingid'), COALESCE(MAX(SpendingID), 1), MAX(SpendingID) IS NOT NULL) FROM SPENDING;
SELECT setval(pg_get_serial_sequence('openproblem', 'problemid'), COALESCE(MAX(ProblemID), 1), MAX(ProblemID) IS NOT NULL) FROM OPENPROBLEM;
SELECT setval(pg_get_serial_sequence('team', 'teamid'), COALESCE(MAX(TeamID), 1), MAX(TeamID) IS NOT NULL) FROM TEAM;
SELECT setval(pg_get_serial_sequence('application', 'applicationid'), COALESCE(MAX(ApplicationID), 1), MAX(ApplicationID) IS NOT NULL) FROM APPLICATION;
SELECT setval(pg_get_serial_sequence('rubriccriterion', 'criterionid'), COALESCE(MAX(CriterionID), 1), MAX(CriterionID) IS NOT NULL) FROM RUBRICCRITERION;
SELECT setval(pg_get_serial_sequence('applicationscore', 'scoreid'), COALESCE(MAX(ScoreID), 1), MAX(ScoreID) IS NOT NULL) FROM APPLICATIONSCORE;
SELECT setval(pg_get_serial_sequence('milestone', 'milestoneid'), COALESCE(MAX(MilestoneID), 1), MAX(MilestoneID) IS NOT NULL) FROM MILESTONE;
SELECT setval(pg_get_serial_sequence('donorupdate', 'donorupdateid'), COALESCE(MAX(DonorUpdateID), 1), MAX(DonorUpdateID) IS NOT NULL) FROM DONORUPDATE;
SELECT setval(pg_get_serial_sequence('donorupdatesource', 'donorupdatesourceid'), COALESCE(MAX(DonorUpdateSourceID), 1), MAX(DonorUpdateSourceID) IS NOT NULL) FROM DONORUPDATESOURCE;

COMMIT;

-- Quick check: row count per table (301 rows in all)
SELECT * FROM (
SELECT 'inquirytype' AS table_name, COUNT(*) AS row_count FROM INQUIRYTYPE
UNION ALL SELECT 'supporttype' AS table_name, COUNT(*) AS row_count FROM SUPPORTTYPE
UNION ALL SELECT 'givingrange' AS table_name, COUNT(*) AS row_count FROM GIVINGRANGE
UNION ALL SELECT 'country' AS table_name, COUNT(*) AS row_count FROM COUNTRY
UNION ALL SELECT 'usstate' AS table_name, COUNT(*) AS row_count FROM USSTATE
UNION ALL SELECT 'inquirystatus' AS table_name, COUNT(*) AS row_count FROM INQUIRYSTATUS
UNION ALL SELECT 'orgtype' AS table_name, COUNT(*) AS row_count FROM ORGTYPE
UNION ALL SELECT 'staffrole' AS table_name, COUNT(*) AS row_count FROM STAFFROLE
UNION ALL SELECT 'entrytype' AS table_name, COUNT(*) AS row_count FROM ENTRYTYPE
UNION ALL SELECT 'reviewstatus' AS table_name, COUNT(*) AS row_count FROM REVIEWSTATUS
UNION ALL SELECT 'projectstatus' AS table_name, COUNT(*) AS row_count FROM PROJECTSTATUS
UNION ALL SELECT 'businessstage' AS table_name, COUNT(*) AS row_count FROM BUSINESSSTAGE
UNION ALL SELECT 'donationmethod' AS table_name, COUNT(*) AS row_count FROM DONATIONMETHOD
UNION ALL SELECT 'documenttype' AS table_name, COUNT(*) AS row_count FROM DOCUMENTTYPE
UNION ALL SELECT 'applicationstatus' AS table_name, COUNT(*) AS row_count FROM APPLICATIONSTATUS
UNION ALL SELECT 'skill' AS table_name, COUNT(*) AS row_count FROM SKILL
UNION ALL SELECT 'contact' AS table_name, COUNT(*) AS row_count FROM CONTACT
UNION ALL SELECT 'organization' AS table_name, COUNT(*) AS row_count FROM ORGANIZATION
UNION ALL SELECT 'newslettersubscriber' AS table_name, COUNT(*) AS row_count FROM NEWSLETTERSUBSCRIBER
UNION ALL SELECT 'volunteer' AS table_name, COUNT(*) AS row_count FROM VOLUNTEER
UNION ALL SELECT 'volunteerskill' AS table_name, COUNT(*) AS row_count FROM VOLUNTEERSKILL
UNION ALL SELECT 'pillar' AS table_name, COUNT(*) AS row_count FROM PILLAR
UNION ALL SELECT 'province' AS table_name, COUNT(*) AS row_count FROM PROVINCE
UNION ALL SELECT 'location' AS table_name, COUNT(*) AS row_count FROM LOCATION
UNION ALL SELECT 'project' AS table_name, COUNT(*) AS row_count FROM PROJECT
UNION ALL SELECT 'business' AS table_name, COUNT(*) AS row_count FROM BUSINESS
UNION ALL SELECT 'volunteerhours' AS table_name, COUNT(*) AS row_count FROM VOLUNTEERHOURS
UNION ALL SELECT 'metrictype' AS table_name, COUNT(*) AS row_count FROM METRICTYPE
UNION ALL SELECT 'boardmember' AS table_name, COUNT(*) AS row_count FROM BOARDMEMBER
UNION ALL SELECT 'staffuser' AS table_name, COUNT(*) AS row_count FROM STAFFUSER
UNION ALL SELECT 'inquiry' AS table_name, COUNT(*) AS row_count FROM INQUIRY
UNION ALL SELECT 'inquirypillar' AS table_name, COUNT(*) AS row_count FROM INQUIRYPILLAR
UNION ALL SELECT 'inquirysupport' AS table_name, COUNT(*) AS row_count FROM INQUIRYSUPPORT
UNION ALL SELECT 'emaillog' AS table_name, COUNT(*) AS row_count FROM EMAILLOG
UNION ALL SELECT 'statushistory' AS table_name, COUNT(*) AS row_count FROM STATUSHISTORY
UNION ALL SELECT 'note' AS table_name, COUNT(*) AS row_count FROM NOTE
UNION ALL SELECT 'donation' AS table_name, COUNT(*) AS row_count FROM DONATION
UNION ALL SELECT 'fieldentry' AS table_name, COUNT(*) AS row_count FROM FIELDENTRY
UNION ALL SELECT 'exchangerate' AS table_name, COUNT(*) AS row_count FROM EXCHANGERATE
UNION ALL SELECT 'entrymetric' AS table_name, COUNT(*) AS row_count FROM ENTRYMETRIC
UNION ALL SELECT 'photo' AS table_name, COUNT(*) AS row_count FROM PHOTO
UNION ALL SELECT 'entryphoto' AS table_name, COUNT(*) AS row_count FROM ENTRYPHOTO
UNION ALL SELECT 'photoconsent' AS table_name, COUNT(*) AS row_count FROM PHOTOCONSENT
UNION ALL SELECT 'story' AS table_name, COUNT(*) AS row_count FROM STORY
UNION ALL SELECT 'storyphoto' AS table_name, COUNT(*) AS row_count FROM STORYPHOTO
UNION ALL SELECT 'storyconsent' AS table_name, COUNT(*) AS row_count FROM STORYCONSENT
UNION ALL SELECT 'auditlog' AS table_name, COUNT(*) AS row_count FROM AUDITLOG
UNION ALL SELECT 'pagecontent' AS table_name, COUNT(*) AS row_count FROM PAGECONTENT
UNION ALL SELECT 'document' AS table_name, COUNT(*) AS row_count FROM DOCUMENT
UNION ALL SELECT 'spending' AS table_name, COUNT(*) AS row_count FROM SPENDING
UNION ALL SELECT 'openproblem' AS table_name, COUNT(*) AS row_count FROM OPENPROBLEM
UNION ALL SELECT 'team' AS table_name, COUNT(*) AS row_count FROM TEAM
UNION ALL SELECT 'application' AS table_name, COUNT(*) AS row_count FROM APPLICATION
UNION ALL SELECT 'rubriccriterion' AS table_name, COUNT(*) AS row_count FROM RUBRICCRITERION
UNION ALL SELECT 'applicationscore' AS table_name, COUNT(*) AS row_count FROM APPLICATIONSCORE
UNION ALL SELECT 'milestone' AS table_name, COUNT(*) AS row_count FROM MILESTONE
UNION ALL SELECT 'donorupdate' AS table_name, COUNT(*) AS row_count FROM DONORUPDATE
UNION ALL SELECT 'donorupdatesource' AS table_name, COUNT(*) AS row_count FROM DONORUPDATESOURCE
) t ORDER BY table_name;
