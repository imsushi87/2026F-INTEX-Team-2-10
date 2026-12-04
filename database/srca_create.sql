-- =====================================================================
-- SRCA (Solomon Rise & Care Association) database: CREATE script
-- PostgreSQL 13 or newer. Repeatable: running it again drops and
-- rebuilds every SRCA table, so ALL DATA IN THESE TABLES IS DELETED.
-- 58 tables (42 data + 16 lookup), 85 foreign keys.
-- Identifiers are unquoted, so PostgreSQL stores them in lowercase.
-- Generated from the approved ERD ('3rd Normal Form w IDs').
-- Run in psql:  \i srca_create.sql   or paste into pgAdmin / DBeaver.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Drop existing tables (children first; CASCADE removes their FKs)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS AIOVERRIDE CASCADE;
DROP TABLE IF EXISTS DONORUPDATESOURCE CASCADE;
DROP TABLE IF EXISTS DONORUPDATE CASCADE;
DROP TABLE IF EXISTS MILESTONE CASCADE;
DROP TABLE IF EXISTS APPLICATIONSCORE CASCADE;
DROP TABLE IF EXISTS RUBRICCRITERION CASCADE;
DROP TABLE IF EXISTS APPLICATION CASCADE;
DROP TABLE IF EXISTS TEAM CASCADE;
DROP TABLE IF EXISTS OPENPROBLEM CASCADE;
DROP TABLE IF EXISTS SPENDING CASCADE;
DROP TABLE IF EXISTS DOCUMENT CASCADE;
DROP TABLE IF EXISTS PAGECONTENT CASCADE;
DROP TABLE IF EXISTS AUDITLOG CASCADE;
DROP TABLE IF EXISTS STORYCONSENT CASCADE;
DROP TABLE IF EXISTS STORYPHOTO CASCADE;
DROP TABLE IF EXISTS STORY CASCADE;
DROP TABLE IF EXISTS PHOTOCONSENT CASCADE;
DROP TABLE IF EXISTS ENTRYPHOTO CASCADE;
DROP TABLE IF EXISTS PHOTO CASCADE;
DROP TABLE IF EXISTS ENTRYMETRIC CASCADE;
DROP TABLE IF EXISTS EXCHANGERATE CASCADE;
DROP TABLE IF EXISTS FIELDENTRY CASCADE;
DROP TABLE IF EXISTS DONATION CASCADE;
DROP TABLE IF EXISTS NOTE CASCADE;
DROP TABLE IF EXISTS STATUSHISTORY CASCADE;
DROP TABLE IF EXISTS EMAILLOG CASCADE;
DROP TABLE IF EXISTS INQUIRYSUPPORT CASCADE;
DROP TABLE IF EXISTS INQUIRYPILLAR CASCADE;
DROP TABLE IF EXISTS INQUIRY CASCADE;
DROP TABLE IF EXISTS STAFFUSER CASCADE;
DROP TABLE IF EXISTS BOARDMEMBER CASCADE;
DROP TABLE IF EXISTS METRICTYPE CASCADE;
DROP TABLE IF EXISTS VOLUNTEERHOURS CASCADE;
DROP TABLE IF EXISTS BUSINESS CASCADE;
DROP TABLE IF EXISTS PROJECT CASCADE;
DROP TABLE IF EXISTS LOCATION CASCADE;
DROP TABLE IF EXISTS PROVINCE CASCADE;
DROP TABLE IF EXISTS PILLAR CASCADE;
DROP TABLE IF EXISTS VOLUNTEERSKILL CASCADE;
DROP TABLE IF EXISTS VOLUNTEER CASCADE;
DROP TABLE IF EXISTS NEWSLETTERSUBSCRIBER CASCADE;
DROP TABLE IF EXISTS ORGANIZATION CASCADE;
DROP TABLE IF EXISTS CONTACT CASCADE;
DROP TABLE IF EXISTS SKILL CASCADE;
DROP TABLE IF EXISTS APPLICATIONSTATUS CASCADE;
DROP TABLE IF EXISTS DOCUMENTTYPE CASCADE;
DROP TABLE IF EXISTS DONATIONMETHOD CASCADE;
DROP TABLE IF EXISTS BUSINESSSTAGE CASCADE;
DROP TABLE IF EXISTS PROJECTSTATUS CASCADE;
DROP TABLE IF EXISTS REVIEWSTATUS CASCADE;
DROP TABLE IF EXISTS ENTRYTYPE CASCADE;
DROP TABLE IF EXISTS STAFFROLE CASCADE;
DROP TABLE IF EXISTS ORGTYPE CASCADE;
DROP TABLE IF EXISTS INQUIRYSTATUS CASCADE;
DROP TABLE IF EXISTS USSTATE CASCADE;
DROP TABLE IF EXISTS COUNTRY CASCADE;
DROP TABLE IF EXISTS GIVINGRANGE CASCADE;
DROP TABLE IF EXISTS SUPPORTTYPE CASCADE;
DROP TABLE IF EXISTS INQUIRYTYPE CASCADE;

-- ---------------------------------------------------------------------
-- Lookup tables
-- ---------------------------------------------------------------------
CREATE TABLE INQUIRYTYPE (
    InquiryTypeID              SERIAL PRIMARY KEY,
    InquiryType                VARCHAR(100) NOT NULL,
    CONSTRAINT uq_inquirytype_inquirytype UNIQUE (InquiryType)
);

CREATE TABLE SUPPORTTYPE (
    SupportTypeID              SERIAL PRIMARY KEY,
    SupportType                VARCHAR(100) NOT NULL,
    CONSTRAINT uq_supporttype_supporttype UNIQUE (SupportType)
);

CREATE TABLE GIVINGRANGE (
    GivingRangeID              SERIAL PRIMARY KEY,
    GivingRange                VARCHAR(100) NOT NULL,
    CONSTRAINT uq_givingrange_givingrange UNIQUE (GivingRange)
);

CREATE TABLE COUNTRY (
    CountryID                  SERIAL PRIMARY KEY,
    Country                    VARCHAR(100) NOT NULL,
    CONSTRAINT uq_country_country UNIQUE (Country)
);

CREATE TABLE USSTATE (
    StateID                    SERIAL PRIMARY KEY,
    State                      VARCHAR(100) NOT NULL,
    CONSTRAINT uq_usstate_state UNIQUE (State)
);

CREATE TABLE INQUIRYSTATUS (
    InquiryStatusID            SERIAL PRIMARY KEY,
    InquiryStatus              VARCHAR(20) NOT NULL,
    CONSTRAINT uq_inquirystatus_inquirystatus UNIQUE (InquiryStatus)
);

CREATE TABLE ORGTYPE (
    OrgTypeID                  SERIAL PRIMARY KEY,
    OrgType                    VARCHAR(100) NOT NULL,
    CONSTRAINT uq_orgtype_orgtype UNIQUE (OrgType)
);

CREATE TABLE STAFFROLE (
    RoleID                     SERIAL PRIMARY KEY,
    Role                       VARCHAR(100) NOT NULL,
    CONSTRAINT uq_staffrole_role UNIQUE (Role)
);

CREATE TABLE ENTRYTYPE (
    EntryTypeID                SERIAL PRIMARY KEY,
    EntryType                  VARCHAR(100) NOT NULL,
    CONSTRAINT uq_entrytype_entrytype UNIQUE (EntryType)
);

CREATE TABLE REVIEWSTATUS (
    ReviewStatusID             SERIAL PRIMARY KEY,
    ReviewStatus               VARCHAR(20) NOT NULL,
    CONSTRAINT uq_reviewstatus_reviewstatus UNIQUE (ReviewStatus)
);

CREATE TABLE PROJECTSTATUS (
    ProjectStatusID            SERIAL PRIMARY KEY,
    ProjectStatus              VARCHAR(20) NOT NULL,
    CONSTRAINT uq_projectstatus_projectstatus UNIQUE (ProjectStatus)
);

CREATE TABLE BUSINESSSTAGE (
    BusinessStageID            SERIAL PRIMARY KEY,
    BusinessStage              VARCHAR(100) NOT NULL,
    CONSTRAINT uq_businessstage_businessstage UNIQUE (BusinessStage)
);

CREATE TABLE DONATIONMETHOD (
    DonationMethodID           SERIAL PRIMARY KEY,
    Method                     VARCHAR(100) NOT NULL,
    CONSTRAINT uq_donationmethod_method UNIQUE (Method)
);

CREATE TABLE DOCUMENTTYPE (
    DocumentTypeID             SERIAL PRIMARY KEY,
    DocumentType               VARCHAR(100) NOT NULL,
    CONSTRAINT uq_documenttype_documenttype UNIQUE (DocumentType)
);

CREATE TABLE APPLICATIONSTATUS (
    ApplicationStatusID        SERIAL PRIMARY KEY,
    ApplicationStatus          VARCHAR(20) NOT NULL,
    CONSTRAINT uq_applicationstatus_applicationstatus UNIQUE (ApplicationStatus)
);

CREATE TABLE SKILL (
    SkillID                    SERIAL PRIMARY KEY,
    Skill                      VARCHAR(100) NOT NULL,
    CONSTRAINT uq_skill_skill UNIQUE (Skill)
);

-- ---------------------------------------------------------------------
-- CRM
-- ---------------------------------------------------------------------
CREATE TABLE CONTACT (
    ContactID                  SERIAL PRIMARY KEY,
    Email                      VARCHAR(255) NOT NULL UNIQUE,
    ContactFirst               VARCHAR(50),
    ContactLast                VARCHAR(50),
    Phone                      VARCHAR(30),
    RelatedPersonFirst         VARCHAR(50),
    RelatedPersonLast          VARCHAR(50),
    Relationship               VARCHAR(20),
    CONSTRAINT ck_contact_email_lowercase CHECK (Email = LOWER(Email)),
    CONSTRAINT ck_contact_email_format CHECK (Email LIKE '%_@_%')
);

CREATE TABLE ORGANIZATION (
    OrgID                      SERIAL PRIMARY KEY,
    OrgName                    VARCHAR(100) NOT NULL UNIQUE,
    OrgTypeID                  INT NOT NULL,
    OrgWebsite                 VARCHAR(255),
    ShowOnPartnerList          BOOLEAN DEFAULT FALSE NOT NULL,
    PartnerSince               DATE,
    CONSTRAINT fk_organization_orgtypeid FOREIGN KEY (OrgTypeID) REFERENCES ORGTYPE (OrgTypeID)
);

CREATE TABLE NEWSLETTERSUBSCRIBER (
    SubscriberID               SERIAL PRIMARY KEY,
    ContactID                  INT NOT NULL UNIQUE,
    SubscribedDate             DATE DEFAULT CURRENT_DATE NOT NULL,
    UnsubscribedDate           DATE,
    SourcePage                 VARCHAR(255),
    CONSTRAINT fk_newslettersubscriber_contactid FOREIGN KEY (ContactID) REFERENCES CONTACT (ContactID) ON DELETE CASCADE,
    CONSTRAINT ck_newslettersubscriber_dates CHECK (UnsubscribedDate IS NULL OR UnsubscribedDate >= SubscribedDate)
);

-- ---------------------------------------------------------------------
-- Donations and volunteers
-- ---------------------------------------------------------------------
CREATE TABLE VOLUNTEER (
    VolunteerID                SERIAL PRIMARY KEY,
    ContactID                  INT NOT NULL UNIQUE,
    Availability               TEXT,
    StartDate                  DATE,
    Active                     BOOLEAN DEFAULT TRUE NOT NULL,
    CONSTRAINT fk_volunteer_contactid FOREIGN KEY (ContactID) REFERENCES CONTACT (ContactID)
);

CREATE TABLE VOLUNTEERSKILL (
    VolunteerSkillID           SERIAL PRIMARY KEY,
    VolunteerID                INT NOT NULL,
    SkillID                    INT NOT NULL,
    CONSTRAINT fk_volunteerskill_volunteerid FOREIGN KEY (VolunteerID) REFERENCES VOLUNTEER (VolunteerID) ON DELETE CASCADE,
    CONSTRAINT fk_volunteerskill_skillid FOREIGN KEY (SkillID) REFERENCES SKILL (SkillID),
    CONSTRAINT uq_volunteerskill_volunteerid_skillid UNIQUE (VolunteerID, SkillID)
);

-- ---------------------------------------------------------------------
-- Programs and field app
-- ---------------------------------------------------------------------
CREATE TABLE PILLAR (
    PillarID                   SERIAL PRIMARY KEY,
    Pillar                     VARCHAR(100) NOT NULL,
    PillarDescription          TEXT,
    PillarGoals                TEXT,
    CONSTRAINT uq_pillar_pillar UNIQUE (Pillar)
);

CREATE TABLE PROVINCE (
    ProvinceID                 SERIAL PRIMARY KEY,
    Province                   VARCHAR(100) NOT NULL,
    CONSTRAINT uq_province_province UNIQUE (Province)
);

CREATE TABLE LOCATION (
    LocationID                 SERIAL PRIMARY KEY,
    Location                   VARCHAR(100) NOT NULL,
    ProvinceID                 INT NOT NULL,
    CONSTRAINT fk_location_provinceid FOREIGN KEY (ProvinceID) REFERENCES PROVINCE (ProvinceID),
    CONSTRAINT uq_location_location_provinceid UNIQUE (Location, ProvinceID)
);

CREATE TABLE PROJECT (
    ProjectID                  SERIAL PRIMARY KEY,
    ProjectName                VARCHAR(100) NOT NULL UNIQUE,
    Description                TEXT,
    PillarID                   INT NOT NULL,
    LocationID                 INT NOT NULL,
    ProjectStatusID            INT NOT NULL,
    StartDate                  DATE,
    EndDate                    DATE,
    CONSTRAINT fk_project_pillarid FOREIGN KEY (PillarID) REFERENCES PILLAR (PillarID),
    CONSTRAINT fk_project_locationid FOREIGN KEY (LocationID) REFERENCES LOCATION (LocationID),
    CONSTRAINT fk_project_projectstatusid FOREIGN KEY (ProjectStatusID) REFERENCES PROJECTSTATUS (ProjectStatusID),
    CONSTRAINT ck_project_dates CHECK (EndDate IS NULL OR StartDate IS NULL OR EndDate >= StartDate)
);

CREATE TABLE BUSINESS (
    BusinessID                 SERIAL PRIMARY KEY,
    BusinessName               VARCHAR(100) NOT NULL UNIQUE,
    Description                TEXT,
    LocationID                 INT NOT NULL,
    BusinessStageID            INT NOT NULL,
    StartDate                  DATE,
    EndDate                    DATE,
    CONSTRAINT fk_business_locationid FOREIGN KEY (LocationID) REFERENCES LOCATION (LocationID),
    CONSTRAINT fk_business_businessstageid FOREIGN KEY (BusinessStageID) REFERENCES BUSINESSSTAGE (BusinessStageID),
    CONSTRAINT ck_business_dates CHECK (EndDate IS NULL OR StartDate IS NULL OR EndDate >= StartDate)
);

-- ---------------------------------------------------------------------
-- Donations and volunteers
-- ---------------------------------------------------------------------
CREATE TABLE VOLUNTEERHOURS (
    VolunteerHoursID           SERIAL PRIMARY KEY,
    VolunteerID                INT NOT NULL,
    HoursDate                  DATE NOT NULL,
    Hours                      NUMERIC(5,2) NOT NULL,
    ProjectID                  INT,
    BusinessID                 INT,
    HoursDescription           TEXT,
    CONSTRAINT fk_volunteerhours_volunteerid FOREIGN KEY (VolunteerID) REFERENCES VOLUNTEER (VolunteerID) ON DELETE CASCADE,
    CONSTRAINT fk_volunteerhours_projectid FOREIGN KEY (ProjectID) REFERENCES PROJECT (ProjectID),
    CONSTRAINT fk_volunteerhours_businessid FOREIGN KEY (BusinessID) REFERENCES BUSINESS (BusinessID),
    CONSTRAINT ck_volunteerhours_hours CHECK (Hours > 0 AND Hours <= 24),
    CONSTRAINT ck_volunteerhours_project_or_business CHECK ((ProjectID IS NULL OR BusinessID IS NULL))
);

-- ---------------------------------------------------------------------
-- Programs and field app
-- ---------------------------------------------------------------------
CREATE TABLE METRICTYPE (
    MetricTypeID               SERIAL PRIMARY KEY,
    MetricType                 VARCHAR(100) NOT NULL,
    Unit                       VARCHAR(20) NOT NULL,
    CONSTRAINT uq_metrictype_metrictype UNIQUE (MetricType)
);

-- ---------------------------------------------------------------------
-- Public site
-- ---------------------------------------------------------------------
CREATE TABLE BOARDMEMBER (
    BoardMemberID              SERIAL PRIMARY KEY,
    MemberFirst                VARCHAR(50) NOT NULL,
    MemberLast                 VARCHAR(50) NOT NULL,
    Title                      VARCHAR(100) NOT NULL,
    Bio                        TEXT,
    Photo                      VARCHAR(255),
    DisplayOrder               INT,
    CONSTRAINT uq_boardmember_memberfirst_memberlast UNIQUE (MemberFirst, MemberLast),
    CONSTRAINT ck_boardmember_order CHECK (DisplayOrder IS NULL OR DisplayOrder >= 1)
);

-- ---------------------------------------------------------------------
-- Staff and security
-- ---------------------------------------------------------------------
CREATE TABLE STAFFUSER (
    StaffID                    SERIAL PRIMARY KEY,
    Email                      VARCHAR(255) NOT NULL UNIQUE,
    StaffFirst                 VARCHAR(50) NOT NULL,
    StaffLast                  VARCHAR(50) NOT NULL,
    RoleID                     INT NOT NULL,
    PasswordHash               VARCHAR(255) NOT NULL,
    CanSubmitFieldEntries      BOOLEAN DEFAULT FALSE NOT NULL,
    MFAEnabled                 BOOLEAN DEFAULT FALSE NOT NULL,
    MFASecret                  VARCHAR(64),
    Active                     BOOLEAN DEFAULT TRUE NOT NULL,
    LastLogin                  TIMESTAMP,
    PublicContact              BOOLEAN DEFAULT FALSE NOT NULL,
    PublicTitle                VARCHAR(100),
    BoardMemberID              INT UNIQUE,
    CONSTRAINT fk_staffuser_roleid FOREIGN KEY (RoleID) REFERENCES STAFFROLE (RoleID),
    CONSTRAINT fk_staffuser_boardmemberid FOREIGN KEY (BoardMemberID) REFERENCES BOARDMEMBER (BoardMemberID) ON DELETE SET NULL,
    CONSTRAINT ck_staffuser_email_lowercase CHECK (Email = LOWER(Email)),
    CONSTRAINT ck_staffuser_email_format CHECK (Email LIKE '%_@_%'),
    CONSTRAINT ck_staffuser_mfa_secret CHECK (MFAEnabled = FALSE OR MFASecret IS NOT NULL)
);

-- ---------------------------------------------------------------------
-- CRM
-- ---------------------------------------------------------------------
CREATE TABLE INQUIRY (
    InquiryID                  SERIAL PRIMARY KEY,
    ContactID                  INT NOT NULL,
    SubmittedDateTime          TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    InquiryTypeID              INT NOT NULL,
    InquiryStatusID            INT NOT NULL,
    OwnerStaffID               INT,
    OrgID                      INT,
    Role                       VARCHAR(100),
    CountryID                  INT NOT NULL,
    StateID                    INT,
    GivingRangeID              INT,
    Program                    VARCHAR(100),
    Message                    TEXT NOT NULL,
    NewsletterOptIn            BOOLEAN DEFAULT FALSE NOT NULL,
    ConsentToContact           BOOLEAN DEFAULT FALSE NOT NULL,
    SourcePage                 VARCHAR(255),
    SpamFlag                   BOOLEAN DEFAULT FALSE NOT NULL,
    ArchivedAt                 TIMESTAMPTZ,
    SubmissionToken            UUID UNIQUE,
    FirstResponseDate          DATE,
    AISuggestedTypeID          INT,
    AISuggestedPillarID        INT,
    AILikelyValue              VARCHAR(20),
    AISuggestedOwnerStaffID    INT,
    AIOverridden               BOOLEAN DEFAULT FALSE NOT NULL,
    OverriddenByStaffID        INT,
    AIDraftReply               TEXT,
    ReplySentDate              DATE,
    ReplySentByStaffID         INT,
    AISpamLikely               BOOLEAN,
    AITriageReason             VARCHAR(500),
    AITriageSource             VARCHAR(10),
    AITriagedAt                TIMESTAMPTZ,
    CONSTRAINT fk_inquiry_contactid FOREIGN KEY (ContactID) REFERENCES CONTACT (ContactID),
    CONSTRAINT fk_inquiry_inquirytypeid FOREIGN KEY (InquiryTypeID) REFERENCES INQUIRYTYPE (InquiryTypeID),
    CONSTRAINT fk_inquiry_inquirystatusid FOREIGN KEY (InquiryStatusID) REFERENCES INQUIRYSTATUS (InquiryStatusID),
    CONSTRAINT fk_inquiry_ownerstaffid FOREIGN KEY (OwnerStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT fk_inquiry_orgid FOREIGN KEY (OrgID) REFERENCES ORGANIZATION (OrgID),
    CONSTRAINT fk_inquiry_countryid FOREIGN KEY (CountryID) REFERENCES COUNTRY (CountryID),
    CONSTRAINT fk_inquiry_stateid FOREIGN KEY (StateID) REFERENCES USSTATE (StateID),
    CONSTRAINT fk_inquiry_givingrangeid FOREIGN KEY (GivingRangeID) REFERENCES GIVINGRANGE (GivingRangeID),
    CONSTRAINT fk_inquiry_aisuggestedtypeid FOREIGN KEY (AISuggestedTypeID) REFERENCES INQUIRYTYPE (InquiryTypeID),
    CONSTRAINT fk_inquiry_aisuggestedpillarid FOREIGN KEY (AISuggestedPillarID) REFERENCES PILLAR (PillarID),
    CONSTRAINT fk_inquiry_aisuggestedownerstaffid FOREIGN KEY (AISuggestedOwnerStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT fk_inquiry_overriddenbystaffid FOREIGN KEY (OverriddenByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT fk_inquiry_replysentbystaffid FOREIGN KEY (ReplySentByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT uq_inquiry_contactid_submitteddatetime UNIQUE (ContactID, SubmittedDateTime),
    CONSTRAINT ck_inquiry_ai_value CHECK (AILikelyValue IN ('Low', 'Medium', 'High')),
    CONSTRAINT ck_inquiry_override_by CHECK (AIOverridden = FALSE OR OverriddenByStaffID IS NOT NULL),
    CONSTRAINT ck_inquiry_ai_source CHECK (AITriageSource IN ('AI', 'Rules'))
);

CREATE TABLE INQUIRYPILLAR (
    InquiryPillarID            SERIAL PRIMARY KEY,
    InquiryID                  INT NOT NULL,
    PillarID                   INT NOT NULL,
    CONSTRAINT fk_inquirypillar_inquiryid FOREIGN KEY (InquiryID) REFERENCES INQUIRY (InquiryID) ON DELETE CASCADE,
    CONSTRAINT fk_inquirypillar_pillarid FOREIGN KEY (PillarID) REFERENCES PILLAR (PillarID),
    CONSTRAINT uq_inquirypillar_inquiryid_pillarid UNIQUE (InquiryID, PillarID)
);

CREATE TABLE INQUIRYSUPPORT (
    InquirySupportID           SERIAL PRIMARY KEY,
    InquiryID                  INT NOT NULL,
    SupportTypeID              INT NOT NULL,
    CONSTRAINT fk_inquirysupport_inquiryid FOREIGN KEY (InquiryID) REFERENCES INQUIRY (InquiryID) ON DELETE CASCADE,
    CONSTRAINT fk_inquirysupport_supporttypeid FOREIGN KEY (SupportTypeID) REFERENCES SUPPORTTYPE (SupportTypeID),
    CONSTRAINT uq_inquirysupport_inquiryid_supporttypeid UNIQUE (InquiryID, SupportTypeID)
);

CREATE TABLE EMAILLOG (
    EmailLogID                 SERIAL PRIMARY KEY,
    InquiryID                  INT NOT NULL,
    EmailType                  VARCHAR(255) NOT NULL,
    EmailSentDate              DATE DEFAULT CURRENT_DATE NOT NULL,
    CONSTRAINT fk_emaillog_inquiryid FOREIGN KEY (InquiryID) REFERENCES INQUIRY (InquiryID) ON DELETE CASCADE,
    CONSTRAINT ck_emaillog_type CHECK (EmailType IN ('Auto-reply', 'Owner notification', 'Reply', 'Overdue reminder'))
);

CREATE TABLE STATUSHISTORY (
    StatusHistoryID            SERIAL PRIMARY KEY,
    InquiryID                  INT NOT NULL,
    InquiryStatusID            INT NOT NULL,
    HistoryDate                DATE DEFAULT CURRENT_DATE NOT NULL,
    ChangedByStaffID           INT,
    CONSTRAINT fk_statushistory_inquiryid FOREIGN KEY (InquiryID) REFERENCES INQUIRY (InquiryID) ON DELETE CASCADE,
    CONSTRAINT fk_statushistory_inquirystatusid FOREIGN KEY (InquiryStatusID) REFERENCES INQUIRYSTATUS (InquiryStatusID),
    CONSTRAINT fk_statushistory_changedbystaffid FOREIGN KEY (ChangedByStaffID) REFERENCES STAFFUSER (StaffID)
);

CREATE TABLE NOTE (
    NoteID                     SERIAL PRIMARY KEY,
    InquiryID                  INT NOT NULL,
    NoteDate                   DATE DEFAULT CURRENT_DATE NOT NULL,
    AuthorStaffID              INT NOT NULL,
    NoteText                   TEXT NOT NULL,
    CONSTRAINT fk_note_inquiryid FOREIGN KEY (InquiryID) REFERENCES INQUIRY (InquiryID) ON DELETE CASCADE,
    CONSTRAINT fk_note_authorstaffid FOREIGN KEY (AuthorStaffID) REFERENCES STAFFUSER (StaffID)
);

-- ---------------------------------------------------------------------
-- Donations and volunteers
-- ---------------------------------------------------------------------
CREATE TABLE DONATION (
    DonationID                 SERIAL PRIMARY KEY,
    ContactID                  INT NOT NULL,
    OrgID                      INT,
    AmountUSD                  NUMERIC(12,2) NOT NULL,
    DateReceived               DATE NOT NULL,
    DonationMethodID           INT NOT NULL,
    Frequency                  VARCHAR(20),
    ReceiptSentDate            DATE,
    RecordedByStaffID          INT NOT NULL,
    Note                       TEXT,
    CONSTRAINT fk_donation_contactid FOREIGN KEY (ContactID) REFERENCES CONTACT (ContactID),
    CONSTRAINT fk_donation_orgid FOREIGN KEY (OrgID) REFERENCES ORGANIZATION (OrgID),
    CONSTRAINT fk_donation_donationmethodid FOREIGN KEY (DonationMethodID) REFERENCES DONATIONMETHOD (DonationMethodID),
    CONSTRAINT fk_donation_recordedbystaffid FOREIGN KEY (RecordedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_donation_amount CHECK (AmountUSD > 0),
    CONSTRAINT ck_donation_frequency CHECK (Frequency IN ('One-time', 'Monthly', 'Quarterly', 'Annual'))
);

-- ---------------------------------------------------------------------
-- Programs and field app
-- ---------------------------------------------------------------------
CREATE TABLE FIELDENTRY (
    FieldEntryID               SERIAL PRIMARY KEY,
    DeviceEntryID              VARCHAR(50) NOT NULL UNIQUE,
    EntryDate                  DATE NOT NULL,
    RecordedByStaffID          INT NOT NULL,
    ProjectID                  INT,
    BusinessID                 INT,
    EntryTypeID                INT NOT NULL,
    Latitude                   NUMERIC(9,6),
    Longitude                  NUMERIC(9,6),
    Note                       TEXT,
    ReviewStatusID             INT NOT NULL,
    ReviewedByStaffID          INT,
    ReviewedDate               DATE,
    RejectionReason            TEXT,
    CreatedOnDevice            TIMESTAMP NOT NULL,
    SyncedAt                   TIMESTAMP,
    Version                    INT DEFAULT 1 NOT NULL,
    CONSTRAINT fk_fieldentry_recordedbystaffid FOREIGN KEY (RecordedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT fk_fieldentry_projectid FOREIGN KEY (ProjectID) REFERENCES PROJECT (ProjectID),
    CONSTRAINT fk_fieldentry_businessid FOREIGN KEY (BusinessID) REFERENCES BUSINESS (BusinessID),
    CONSTRAINT fk_fieldentry_entrytypeid FOREIGN KEY (EntryTypeID) REFERENCES ENTRYTYPE (EntryTypeID),
    CONSTRAINT fk_fieldentry_reviewstatusid FOREIGN KEY (ReviewStatusID) REFERENCES REVIEWSTATUS (ReviewStatusID),
    CONSTRAINT fk_fieldentry_reviewedbystaffid FOREIGN KEY (ReviewedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_fieldentry_exactly_one_project_or_business CHECK ((ProjectID IS NULL) <> (BusinessID IS NULL)),
    CONSTRAINT ck_fieldentry_latitude CHECK (Latitude IS NULL OR Latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_fieldentry_longitude CHECK (Longitude IS NULL OR Longitude BETWEEN -180 AND 180),
    CONSTRAINT ck_fieldentry_version CHECK (Version >= 1)
);

CREATE TABLE EXCHANGERATE (
    ExchangeRateID             SERIAL PRIMARY KEY,
    EffectiveDate              DATE NOT NULL UNIQUE,
    SBDPerUSD                  NUMERIC(10,4) NOT NULL,
    EnteredByStaffID           INT,
    CONSTRAINT fk_exchangerate_enteredbystaffid FOREIGN KEY (EnteredByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_exchangerate_rate CHECK (SBDPerUSD > 0)
);

CREATE TABLE ENTRYMETRIC (
    EntryMetricID              SERIAL PRIMARY KEY,
    FieldEntryID               INT NOT NULL,
    MetricTypeID               INT NOT NULL,
    MetricValue                NUMERIC(12,2) NOT NULL,
    CONSTRAINT fk_entrymetric_fieldentryid FOREIGN KEY (FieldEntryID) REFERENCES FIELDENTRY (FieldEntryID) ON DELETE CASCADE,
    CONSTRAINT fk_entrymetric_metrictypeid FOREIGN KEY (MetricTypeID) REFERENCES METRICTYPE (MetricTypeID),
    CONSTRAINT uq_entrymetric_fieldentryid_metrictypeid UNIQUE (FieldEntryID, MetricTypeID),
    CONSTRAINT ck_entrymetric_value CHECK (MetricValue >= 0)
);

-- ---------------------------------------------------------------------
-- Photos and stories
-- ---------------------------------------------------------------------
CREATE TABLE PHOTO (
    PhotoID                    SERIAL PRIMARY KEY,
    PhotoFile                  VARCHAR(255) NOT NULL UNIQUE,
    PhotoCaption               VARCHAR(100),
    PhotoAltText               VARCHAR(100) NOT NULL,
    PhotoThumbnail             VARCHAR(255),
    UploadStatus               VARCHAR(20) DEFAULT 'Pending' NOT NULL,
    UploadDate                 DATE DEFAULT CURRENT_DATE,
    UploadedByStaffID          INT,
    CONSTRAINT fk_photo_uploadedbystaffid FOREIGN KEY (UploadedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_photo_upload_status CHECK (UploadStatus IN ('Pending', 'Uploaded', 'Failed'))
);

CREATE TABLE ENTRYPHOTO (
    EntryPhotoID               SERIAL PRIMARY KEY,
    FieldEntryID               INT NOT NULL,
    PhotoID                    INT NOT NULL,
    PhotoNum                   INT,
    CONSTRAINT fk_entryphoto_fieldentryid FOREIGN KEY (FieldEntryID) REFERENCES FIELDENTRY (FieldEntryID) ON DELETE CASCADE,
    CONSTRAINT fk_entryphoto_photoid FOREIGN KEY (PhotoID) REFERENCES PHOTO (PhotoID) ON DELETE CASCADE,
    CONSTRAINT uq_entryphoto_fieldentryid_photoid UNIQUE (FieldEntryID, PhotoID),
    CONSTRAINT ck_entryphoto_photo_num CHECK (PhotoNum IS NULL OR PhotoNum >= 1)
);

CREATE TABLE PHOTOCONSENT (
    PhotoConsentID             SERIAL PRIMARY KEY,
    PhotoID                    INT NOT NULL,
    ConsentFirst               VARCHAR(50) NOT NULL,
    ConsentLast                VARCHAR(50) NOT NULL,
    IsMinor                    BOOLEAN DEFAULT FALSE NOT NULL,
    GuardianFirst              VARCHAR(50),
    GuardianLast               VARCHAR(50),
    ConsentDate                DATE NOT NULL,
    ConsentMethod              VARCHAR(20) NOT NULL,
    Withdrawn                  BOOLEAN DEFAULT FALSE NOT NULL,
    WithdrawnDate              DATE,
    WithdrawnByStaffID         INT,
    CONSTRAINT fk_photoconsent_photoid FOREIGN KEY (PhotoID) REFERENCES PHOTO (PhotoID) ON DELETE CASCADE,
    CONSTRAINT fk_photoconsent_withdrawnbystaffid FOREIGN KEY (WithdrawnByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_photoconsent_minor_needs_guardian CHECK (IsMinor = FALSE OR (GuardianFirst IS NOT NULL AND GuardianLast IS NOT NULL)),
    CONSTRAINT ck_photoconsent_withdrawn_needs_date CHECK (Withdrawn = FALSE OR WithdrawnDate IS NOT NULL),
    CONSTRAINT ck_photoconsent_method CHECK (ConsentMethod IN ('Verbal', 'Written'))
);

CREATE TABLE STORY (
    StoryID                    SERIAL PRIMARY KEY,
    StoryTitle                 VARCHAR(100) NOT NULL,
    StoryBody                  TEXT NOT NULL,
    ProjectID                  INT,
    BusinessID                 INT,
    FieldEntryID               INT UNIQUE,
    StoryStatus                VARCHAR(20) DEFAULT 'Draft' NOT NULL,
    PublishedDate              DATE,
    WrittenByStaffID           INT NOT NULL,
    CONSTRAINT fk_story_projectid FOREIGN KEY (ProjectID) REFERENCES PROJECT (ProjectID),
    CONSTRAINT fk_story_businessid FOREIGN KEY (BusinessID) REFERENCES BUSINESS (BusinessID),
    CONSTRAINT fk_story_fieldentryid FOREIGN KEY (FieldEntryID) REFERENCES FIELDENTRY (FieldEntryID) ON DELETE SET NULL,
    CONSTRAINT fk_story_writtenbystaffid FOREIGN KEY (WrittenByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_story_status CHECK (StoryStatus IN ('Draft', 'Published', 'Withdrawn')),
    CONSTRAINT ck_story_project_or_business CHECK ((ProjectID IS NULL OR BusinessID IS NULL)),
    CONSTRAINT ck_story_published_date CHECK (StoryStatus <> 'Published' OR PublishedDate IS NOT NULL)
);

CREATE TABLE STORYPHOTO (
    StoryPhotoID               SERIAL PRIMARY KEY,
    StoryID                    INT NOT NULL,
    PhotoID                    INT NOT NULL,
    CONSTRAINT fk_storyphoto_storyid FOREIGN KEY (StoryID) REFERENCES STORY (StoryID) ON DELETE CASCADE,
    CONSTRAINT fk_storyphoto_photoid FOREIGN KEY (PhotoID) REFERENCES PHOTO (PhotoID) ON DELETE CASCADE,
    CONSTRAINT uq_storyphoto_storyid_photoid UNIQUE (StoryID, PhotoID)
);

CREATE TABLE STORYCONSENT (
    StoryConsentID             SERIAL PRIMARY KEY,
    StoryID                    INT NOT NULL,
    ConsentFirst               VARCHAR(50) NOT NULL,
    ConsentLast                VARCHAR(50) NOT NULL,
    IsMinor                    BOOLEAN DEFAULT FALSE NOT NULL,
    GuardianFirst              VARCHAR(50),
    GuardianLast               VARCHAR(50),
    ConsentDate                DATE NOT NULL,
    ConsentMethod              VARCHAR(20) NOT NULL,
    Withdrawn                  BOOLEAN DEFAULT FALSE NOT NULL,
    WithdrawnDate              DATE,
    WithdrawnByStaffID         INT,
    CONSTRAINT fk_storyconsent_storyid FOREIGN KEY (StoryID) REFERENCES STORY (StoryID) ON DELETE CASCADE,
    CONSTRAINT fk_storyconsent_withdrawnbystaffid FOREIGN KEY (WithdrawnByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_storyconsent_minor_needs_guardian CHECK (IsMinor = FALSE OR (GuardianFirst IS NOT NULL AND GuardianLast IS NOT NULL)),
    CONSTRAINT ck_storyconsent_withdrawn_needs_date CHECK (Withdrawn = FALSE OR WithdrawnDate IS NOT NULL),
    CONSTRAINT ck_storyconsent_method CHECK (ConsentMethod IN ('Verbal', 'Written'))
);

-- ---------------------------------------------------------------------
-- Staff and security
-- ---------------------------------------------------------------------
CREATE TABLE AUDITLOG (
    AuditLogID                 SERIAL PRIMARY KEY,
    StaffID                    INT NOT NULL,
    AuditDateTime              TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    AuditAction                VARCHAR(20) NOT NULL,
    AuditTable                 VARCHAR(100) NOT NULL,
    AuditRecord                VARCHAR(100),
    CONSTRAINT fk_auditlog_staffid FOREIGN KEY (StaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_auditlog_action CHECK (AuditAction IN ('Create', 'Update', 'Delete', 'Approve', 'Reject', 'Publish', 'Export', 'Login'))
);

-- ---------------------------------------------------------------------
-- Public site
-- ---------------------------------------------------------------------
CREATE TABLE PAGECONTENT (
    PageContentID              SERIAL PRIMARY KEY,
    Page                       VARCHAR(100) NOT NULL,
    Section                    VARCHAR(100) NOT NULL,
    Version                    INT DEFAULT 1 NOT NULL,
    Content                    TEXT NOT NULL,
    Status                     VARCHAR(20) DEFAULT 'Draft' NOT NULL,
    EditedByStaffID            INT NOT NULL,
    EditedDate                 DATE DEFAULT CURRENT_DATE NOT NULL,
    PublishedByStaffID         INT,
    PublishedDate              DATE,
    CONSTRAINT fk_pagecontent_editedbystaffid FOREIGN KEY (EditedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT fk_pagecontent_publishedbystaffid FOREIGN KEY (PublishedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT uq_pagecontent_page_section_version UNIQUE (Page, Section, Version),
    CONSTRAINT ck_pagecontent_status CHECK (Status IN ('Draft', 'Published')),
    CONSTRAINT ck_pagecontent_version CHECK (Version >= 1),
    CONSTRAINT ck_pagecontent_published_by CHECK (Status <> 'Published' OR (PublishedByStaffID IS NOT NULL AND PublishedDate IS NOT NULL))
);

CREATE TABLE DOCUMENT (
    DocumentID                 SERIAL PRIMARY KEY,
    DocumentTitle              VARCHAR(100) NOT NULL,
    Year                       INT NOT NULL,
    DocumentTypeID             INT NOT NULL,
    File                       VARCHAR(255) NOT NULL,
    PublishedDate              DATE NOT NULL,
    PublishedByStaffID         INT NOT NULL,
    CONSTRAINT fk_document_documenttypeid FOREIGN KEY (DocumentTypeID) REFERENCES DOCUMENTTYPE (DocumentTypeID),
    CONSTRAINT fk_document_publishedbystaffid FOREIGN KEY (PublishedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT uq_document_documenttitle_year UNIQUE (DocumentTitle, Year),
    CONSTRAINT ck_document_year CHECK (Year BETWEEN 1990 AND 2100)
);

CREATE TABLE SPENDING (
    SpendingID                 SERIAL PRIMARY KEY,
    DocumentID                 INT NOT NULL,
    SpendingCategory           VARCHAR(100) NOT NULL,
    SpendingAmountUSD          NUMERIC(12,2) NOT NULL,
    CONSTRAINT fk_spending_documentid FOREIGN KEY (DocumentID) REFERENCES DOCUMENT (DocumentID) ON DELETE CASCADE,
    CONSTRAINT uq_spending_documentid_spendingcategory UNIQUE (DocumentID, SpendingCategory),
    CONSTRAINT ck_spending_amount CHECK (SpendingAmountUSD >= 0)
);

-- ---------------------------------------------------------------------
-- University project board
-- ---------------------------------------------------------------------
CREATE TABLE OPENPROBLEM (
    ProblemID                  SERIAL PRIMARY KEY,
    ProblemTitle               VARCHAR(100) NOT NULL UNIQUE,
    ProblemDescription         TEXT NOT NULL,
    ProjectID                  INT,
    BusinessID                 INT,
    FundingAvailable           NUMERIC(12,2),
    ProblemStatus              VARCHAR(20) DEFAULT 'Open' NOT NULL,
    PostedDate                 DATE DEFAULT CURRENT_DATE NOT NULL,
    CONSTRAINT fk_openproblem_projectid FOREIGN KEY (ProjectID) REFERENCES PROJECT (ProjectID),
    CONSTRAINT fk_openproblem_businessid FOREIGN KEY (BusinessID) REFERENCES BUSINESS (BusinessID),
    CONSTRAINT ck_openproblem_status CHECK (ProblemStatus IN ('Open', 'Assigned', 'Closed')),
    CONSTRAINT ck_openproblem_funding CHECK (FundingAvailable IS NULL OR FundingAvailable >= 0),
    CONSTRAINT ck_openproblem_project_or_business CHECK ((ProjectID IS NULL OR BusinessID IS NULL))
);

CREATE TABLE TEAM (
    TeamID                     SERIAL PRIMARY KEY,
    TeamName                   VARCHAR(100) NOT NULL UNIQUE,
    UniversityOrgID            INT NOT NULL,
    Program                    VARCHAR(100),
    TeamLeadFirst              VARCHAR(50) NOT NULL,
    TeamLeadLast               VARCHAR(50) NOT NULL,
    TeamLeadEmail              VARCHAR(255) NOT NULL,
    TeamSize                   INT NOT NULL,
    CONSTRAINT fk_team_universityorgid FOREIGN KEY (UniversityOrgID) REFERENCES ORGANIZATION (OrgID),
    CONSTRAINT ck_team_email_format CHECK (TeamLeadEmail LIKE '%_@_%'),
    CONSTRAINT ck_team_size CHECK (TeamSize > 0)
);

CREATE TABLE APPLICATION (
    ApplicationID              SERIAL PRIMARY KEY,
    ProblemID                  INT NOT NULL,
    TeamID                     INT NOT NULL,
    Proposal                   TEXT NOT NULL,
    SubmittedDate              DATE DEFAULT CURRENT_DATE NOT NULL,
    ApplicationStatusID        INT NOT NULL,
    CONSTRAINT fk_application_problemid FOREIGN KEY (ProblemID) REFERENCES OPENPROBLEM (ProblemID),
    CONSTRAINT fk_application_teamid FOREIGN KEY (TeamID) REFERENCES TEAM (TeamID),
    CONSTRAINT fk_application_applicationstatusid FOREIGN KEY (ApplicationStatusID) REFERENCES APPLICATIONSTATUS (ApplicationStatusID),
    CONSTRAINT uq_application_problemid_teamid UNIQUE (ProblemID, TeamID)
);

CREATE TABLE RUBRICCRITERION (
    CriterionID                SERIAL PRIMARY KEY,
    Criterion                  VARCHAR(100) NOT NULL,
    MaxPoints                  INT NOT NULL,
    CONSTRAINT uq_rubriccriterion_criterion UNIQUE (Criterion),
    CONSTRAINT ck_rubriccriterion_max_points CHECK (MaxPoints > 0)
);

CREATE TABLE APPLICATIONSCORE (
    ScoreID                    SERIAL PRIMARY KEY,
    ApplicationID              INT NOT NULL,
    CriterionID                INT NOT NULL,
    ReviewerStaffID            INT NOT NULL,
    Score                      INT NOT NULL,
    CONSTRAINT fk_applicationscore_applicationid FOREIGN KEY (ApplicationID) REFERENCES APPLICATION (ApplicationID) ON DELETE CASCADE,
    CONSTRAINT fk_applicationscore_criterionid FOREIGN KEY (CriterionID) REFERENCES RUBRICCRITERION (CriterionID),
    CONSTRAINT fk_applicationscore_reviewerstaffid FOREIGN KEY (ReviewerStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT uq_applicationscore_applicationid_criterionid_reviewerstaffid UNIQUE (ApplicationID, CriterionID, ReviewerStaffID),
    CONSTRAINT ck_applicationscore_score CHECK (Score >= 0)
);

CREATE TABLE MILESTONE (
    MilestoneID                SERIAL PRIMARY KEY,
    ApplicationID              INT NOT NULL,
    MilestoneNum               INT NOT NULL,
    MilestoneDescription       VARCHAR(100) NOT NULL,
    MilestoneDueDate           DATE NOT NULL,
    MilestoneAmount            NUMERIC(12,2) NOT NULL,
    FundingReleasedDate        DATE,
    ReleasedByStaffID          INT,
    ReportDate                 DATE,
    ReportText                 TEXT,
    ReportFile                 VARCHAR(255),
    CONSTRAINT fk_milestone_applicationid FOREIGN KEY (ApplicationID) REFERENCES APPLICATION (ApplicationID) ON DELETE CASCADE,
    CONSTRAINT fk_milestone_releasedbystaffid FOREIGN KEY (ReleasedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT uq_milestone_applicationid_milestonenum UNIQUE (ApplicationID, MilestoneNum),
    CONSTRAINT ck_milestone_num CHECK (MilestoneNum >= 1),
    CONSTRAINT ck_milestone_amount CHECK (MilestoneAmount >= 0),
    CONSTRAINT ck_milestone_released_by CHECK (FundingReleasedDate IS NULL OR ReleasedByStaffID IS NOT NULL)
);

-- ---------------------------------------------------------------------
-- Donor updates
-- ---------------------------------------------------------------------
CREATE TABLE DONORUPDATE (
    DonorUpdateID              SERIAL PRIMARY KEY,
    PeriodStart                DATE NOT NULL,
    PeriodEnd                  DATE NOT NULL,
    DraftText                  TEXT NOT NULL,
    Status                     VARCHAR(20) DEFAULT 'Draft' NOT NULL,
    ApprovedByStaffID          INT,
    ApprovedDate               DATE,
    CONSTRAINT fk_donorupdate_approvedbystaffid FOREIGN KEY (ApprovedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT uq_donorupdate_periodstart UNIQUE (PeriodStart),
    CONSTRAINT ck_donorupdate_status CHECK (Status IN ('Draft', 'Approved', 'Sent')),
    CONSTRAINT ck_donorupdate_period CHECK (PeriodEnd >= PeriodStart),
    CONSTRAINT ck_donorupdate_approved_by CHECK (Status = 'Draft' OR (ApprovedByStaffID IS NOT NULL AND ApprovedDate IS NOT NULL))
);

CREATE TABLE DONORUPDATESOURCE (
    DonorUpdateSourceID        SERIAL PRIMARY KEY,
    DonorUpdateID              INT NOT NULL,
    FieldEntryID               INT NOT NULL,
    CONSTRAINT fk_donorupdatesource_donorupdateid FOREIGN KEY (DonorUpdateID) REFERENCES DONORUPDATE (DonorUpdateID) ON DELETE CASCADE,
    CONSTRAINT fk_donorupdatesource_fieldentryid FOREIGN KEY (FieldEntryID) REFERENCES FIELDENTRY (FieldEntryID) ON DELETE CASCADE,
    CONSTRAINT uq_donorupdatesource_donorupdateid_fieldentryid UNIQUE (DonorUpdateID, FieldEntryID)
);

-- ---------------------------------------------------------------------
-- AI triage review log (database/004_ai_features.sql on existing databases)
-- ---------------------------------------------------------------------
CREATE TABLE AIOVERRIDE (
    AIOverrideID               SERIAL PRIMARY KEY,
    InquiryID                  INT NOT NULL,
    Field                      VARCHAR(10) NOT NULL,
    SuggestedValue             VARCHAR(100),
    FinalValue                 VARCHAR(100),
    Accepted                   BOOLEAN NOT NULL,
    SuggestionSource           VARCHAR(10) NOT NULL,
    ReviewedByStaffID          INT NOT NULL,
    ReviewedAt                 TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT fk_aioverride_inquiryid FOREIGN KEY (InquiryID) REFERENCES INQUIRY (InquiryID) ON DELETE CASCADE,
    CONSTRAINT fk_aioverride_reviewedbystaffid FOREIGN KEY (ReviewedByStaffID) REFERENCES STAFFUSER (StaffID),
    CONSTRAINT ck_aioverride_field CHECK (Field IN ('Type', 'Pillar', 'Value', 'Spam', 'Owner')),
    CONSTRAINT ck_aioverride_source CHECK (SuggestionSource IN ('AI', 'Rules'))
);

-- ---------------------------------------------------------------------
-- Indexes on foreign keys (PostgreSQL does not create these itself)
-- ---------------------------------------------------------------------
CREATE INDEX ix_organization_orgtypeid ON ORGANIZATION (OrgTypeID);
CREATE INDEX ix_volunteerskill_skillid ON VOLUNTEERSKILL (SkillID);
CREATE INDEX ix_location_provinceid ON LOCATION (ProvinceID);
CREATE INDEX ix_project_pillarid ON PROJECT (PillarID);
CREATE INDEX ix_project_locationid ON PROJECT (LocationID);
CREATE INDEX ix_project_projectstatusid ON PROJECT (ProjectStatusID);
CREATE INDEX ix_business_locationid ON BUSINESS (LocationID);
CREATE INDEX ix_business_businessstageid ON BUSINESS (BusinessStageID);
CREATE INDEX ix_volunteerhours_volunteerid ON VOLUNTEERHOURS (VolunteerID);
CREATE INDEX ix_volunteerhours_projectid ON VOLUNTEERHOURS (ProjectID);
CREATE INDEX ix_volunteerhours_businessid ON VOLUNTEERHOURS (BusinessID);
CREATE INDEX ix_staffuser_roleid ON STAFFUSER (RoleID);
CREATE INDEX ix_inquiry_inquirytypeid ON INQUIRY (InquiryTypeID);
CREATE INDEX ix_inquiry_inquirystatusid ON INQUIRY (InquiryStatusID);
CREATE INDEX ix_inquiry_ownerstaffid ON INQUIRY (OwnerStaffID);
CREATE INDEX ix_inquiry_orgid ON INQUIRY (OrgID);
CREATE INDEX ix_inquiry_countryid ON INQUIRY (CountryID);
CREATE INDEX ix_inquiry_stateid ON INQUIRY (StateID);
CREATE INDEX ix_inquiry_givingrangeid ON INQUIRY (GivingRangeID);
CREATE INDEX ix_inquiry_aisuggestedtypeid ON INQUIRY (AISuggestedTypeID);
CREATE INDEX ix_inquiry_aisuggestedpillarid ON INQUIRY (AISuggestedPillarID);
CREATE INDEX ix_inquiry_aisuggestedownerstaffid ON INQUIRY (AISuggestedOwnerStaffID);
CREATE INDEX ix_inquiry_overriddenbystaffid ON INQUIRY (OverriddenByStaffID);
CREATE INDEX ix_inquiry_replysentbystaffid ON INQUIRY (ReplySentByStaffID);
CREATE INDEX ix_inquirypillar_pillarid ON INQUIRYPILLAR (PillarID);
CREATE INDEX ix_inquirysupport_supporttypeid ON INQUIRYSUPPORT (SupportTypeID);
CREATE INDEX ix_emaillog_inquiryid ON EMAILLOG (InquiryID);
CREATE INDEX ix_statushistory_inquiryid ON STATUSHISTORY (InquiryID);
CREATE INDEX ix_statushistory_inquirystatusid ON STATUSHISTORY (InquiryStatusID);
CREATE INDEX ix_statushistory_changedbystaffid ON STATUSHISTORY (ChangedByStaffID);
CREATE INDEX ix_note_inquiryid ON NOTE (InquiryID);
CREATE INDEX ix_note_authorstaffid ON NOTE (AuthorStaffID);
CREATE INDEX ix_donation_contactid ON DONATION (ContactID);
CREATE INDEX ix_donation_orgid ON DONATION (OrgID);
CREATE INDEX ix_donation_donationmethodid ON DONATION (DonationMethodID);
CREATE INDEX ix_donation_recordedbystaffid ON DONATION (RecordedByStaffID);
CREATE INDEX ix_fieldentry_recordedbystaffid ON FIELDENTRY (RecordedByStaffID);
CREATE INDEX ix_fieldentry_projectid ON FIELDENTRY (ProjectID);
CREATE INDEX ix_fieldentry_businessid ON FIELDENTRY (BusinessID);
CREATE INDEX ix_fieldentry_entrytypeid ON FIELDENTRY (EntryTypeID);
CREATE INDEX ix_fieldentry_reviewstatusid ON FIELDENTRY (ReviewStatusID);
CREATE INDEX ix_fieldentry_reviewedbystaffid ON FIELDENTRY (ReviewedByStaffID);
CREATE INDEX ix_exchangerate_enteredbystaffid ON EXCHANGERATE (EnteredByStaffID);
CREATE INDEX ix_entrymetric_metrictypeid ON ENTRYMETRIC (MetricTypeID);
CREATE INDEX ix_photo_uploadedbystaffid ON PHOTO (UploadedByStaffID);
CREATE INDEX ix_entryphoto_photoid ON ENTRYPHOTO (PhotoID);
CREATE INDEX ix_photoconsent_photoid ON PHOTOCONSENT (PhotoID);
CREATE INDEX ix_photoconsent_withdrawnbystaffid ON PHOTOCONSENT (WithdrawnByStaffID);
CREATE INDEX ix_story_projectid ON STORY (ProjectID);
CREATE INDEX ix_story_businessid ON STORY (BusinessID);
CREATE INDEX ix_story_writtenbystaffid ON STORY (WrittenByStaffID);
CREATE INDEX ix_storyphoto_photoid ON STORYPHOTO (PhotoID);
CREATE INDEX ix_storyconsent_storyid ON STORYCONSENT (StoryID);
CREATE INDEX ix_storyconsent_withdrawnbystaffid ON STORYCONSENT (WithdrawnByStaffID);
CREATE INDEX ix_auditlog_staffid ON AUDITLOG (StaffID);
CREATE INDEX ix_pagecontent_editedbystaffid ON PAGECONTENT (EditedByStaffID);
CREATE INDEX ix_pagecontent_publishedbystaffid ON PAGECONTENT (PublishedByStaffID);
CREATE INDEX ix_document_documenttypeid ON DOCUMENT (DocumentTypeID);
CREATE INDEX ix_document_publishedbystaffid ON DOCUMENT (PublishedByStaffID);
CREATE INDEX ix_openproblem_projectid ON OPENPROBLEM (ProjectID);
CREATE INDEX ix_openproblem_businessid ON OPENPROBLEM (BusinessID);
CREATE INDEX ix_team_universityorgid ON TEAM (UniversityOrgID);
CREATE INDEX ix_application_teamid ON APPLICATION (TeamID);
CREATE INDEX ix_application_applicationstatusid ON APPLICATION (ApplicationStatusID);
CREATE INDEX ix_applicationscore_criterionid ON APPLICATIONSCORE (CriterionID);
CREATE INDEX ix_applicationscore_reviewerstaffid ON APPLICATIONSCORE (ReviewerStaffID);
CREATE INDEX ix_milestone_releasedbystaffid ON MILESTONE (ReleasedByStaffID);
CREATE INDEX ix_donorupdate_approvedbystaffid ON DONORUPDATE (ApprovedByStaffID);
CREATE INDEX ix_donorupdatesource_fieldentryid ON DONORUPDATESOURCE (FieldEntryID);
CREATE INDEX ix_aioverride_inquiryid ON AIOVERRIDE (InquiryID);
CREATE INDEX ix_aioverride_reviewedbystaffid ON AIOVERRIDE (ReviewedByStaffID);

COMMIT;

-- Quick check: should return 59
SELECT COUNT(*) AS srca_tables FROM information_schema.tables
 WHERE table_schema = current_schema() AND table_name IN ('inquirytype', 'supporttype', 'givingrange', 'country', 'usstate', 'inquirystatus', 'orgtype', 'staffrole', 'entrytype', 'reviewstatus', 'projectstatus', 'businessstage', 'donationmethod', 'documenttype', 'applicationstatus', 'skill', 'contact', 'organization', 'newslettersubscriber', 'volunteer', 'volunteerskill', 'pillar', 'province', 'location', 'project', 'business', 'volunteerhours', 'metrictype', 'boardmember', 'staffuser', 'inquiry', 'inquirypillar', 'inquirysupport', 'emaillog', 'statushistory', 'note', 'donation', 'fieldentry', 'exchangerate', 'entrymetric', 'photo', 'entryphoto', 'photoconsent', 'story', 'storyphoto', 'storyconsent', 'auditlog', 'pagecontent', 'document', 'spending', 'openproblem', 'team', 'application', 'rubriccriterion', 'applicationscore', 'milestone', 'donorupdate', 'donorupdatesource', 'aioverride');
