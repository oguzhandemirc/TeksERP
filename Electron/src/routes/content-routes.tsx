import { Navigate, type RouteObject } from "react-router-dom";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import {
  DOCUMENT_DESIGN_READ,
  DOCUMENTS_HUB_ACCESS,
  QUALITY_HUB_ACCESS,
  LICENSE_ACCESS,
  SETTINGS_COMPANY_ACCESS,
  SETTINGS_FLAGS_ACCESS,
  SETTINGS_PRINTING_ACCESS,
  SETTINGS_WORKSTATION_ACCESS,
  SYSTEM_ACTIVITY_ACCESS,
  SYSTEM_BACKUPS_ACCESS,
  SYSTEM_CLIENTS_ACCESS,
  SYSTEM_HUB_ACCESS,
  SYSTEM_PRINT_HISTORY_ACCESS,
  SYSTEM_ROLL_ARCHIVE_ACCESS,
  SYSTEM_SERVER_STATUS_ACCESS,
  SYSTEM_WORK_SESSIONS_ACCESS,
  NOTIFICATION_PROFILES_ACCESS, // bildirim:
} from "@/lib/permissions";
import { ForbiddenPage } from "@/pages/Forbidden/ForbiddenPage";
import { DashboardPage } from "@/pages/Dashboard/DashboardPage";
import { SettingsPage } from "@/pages/Settings/SettingsPage";
import { NotificationSettingsPage } from "@/pages/Settings/Notifications/NotificationSettingsPage";
import { ReleaseNotesPage } from "@/pages/ReleaseNotes/ReleaseNotesPage";
import { DestekPage } from "@/pages/Destek/DestekPage";
import { NotificationsPage } from "@/pages/Notifications/NotificationsPage"; // bildirim:
import { NotificationProfilesPage } from "@/pages/System/NotificationProfiles/NotificationProfilesPage"; // bildirim:
import { DefinitionsHubPage } from "@/pages/Definitions/DefinitionsHubPage";
import { WarpSpecsPage } from "@/pages/WarpSpecs/WarpSpecsPage";
import { BeamBodiesPage } from "@/pages/BeamBodies/BeamBodiesPage";
import { BeamBodyPage } from "@/pages/BeamBodies/BeamBodyPage";
import { WeaveDesignsPage } from "@/pages/WeaveDesigns/WeaveDesignsPage";
import { DrawingInPlansPage } from "@/pages/DrawingInPlans/DrawingInPlansPage";
import { WeaveDesignDetailPage } from "@/pages/WeaveDesigns/WeaveDesignDetailPage";
import { WeftSpecsPage } from "@/pages/WeftSpecs/WeftSpecsPage";
import { AccessHubPage } from "@/pages/Access/AccessHubPage";
import { AccessUsersPage } from "@/pages/Access/Users/AccessUsersPage";
import { UserFootprintPage } from "@/pages/Access/Users/footprint/UserFootprintPage";
import { TemplatesPage } from "@/pages/Access/Templates/TemplatesPage";
import { PermissionsCatalogPage } from "@/pages/Access/Permissions/PermissionsCatalogPage";
import { PatronCloudPage } from "@/pages/Access/PatronCloud/PatronCloudPage";
import { PatronPhonePage } from "@/pages/Access/PatronPhone/PatronPhonePage";
import { ItemsPage } from "@/pages/Items/ItemsPage";
import { FabricTypesPage, FiberTypesPage } from "@/pages/FabricFiberTypes/ClassTypePage";
import { ProductionStationsPage } from "@/pages/Stations/ProductionStationsPage";
import { EtiketlerPage } from "@/pages/Labels/EtiketlerPage";
import { MachinesPage } from "@/pages/Machines/MachinesPage";
import { PeripheralDevicesPage } from "@/pages/PeripheralDevices/PeripheralDevicesPage";
import { DefectTypesPage } from "@/pages/DefectTypes/DefectTypesPage";
import { ReasonPresetsPage } from "@/pages/ReasonPresets/ReasonPresetsPage";
import { SackTagsPage } from "@/pages/SackTags/SackTagsPage";
import { QualityGradesPage } from "@/pages/QualityGrades/QualityGradesPage";
import { ColorsPage } from "@/pages/Colors/ColorsPage";
import { ReturnReasonsPage } from "@/pages/ReturnReasons/ReturnReasonsPage";
import { WarehousesPage } from "@/pages/Warehouses/WarehousesPage";
import { GoodsReceiptsPage } from "@/pages/Operations/GoodsReceipts/GoodsReceiptsPage";
import { ConsumableStockPage } from "@/pages/Operations/ConsumableStock/ConsumableStockPage";
import { IncomingDocumentsPage } from "@/pages/Operations/GelenBelgeler/GelenBelgelerPage";
import { ConsignedWorkPage } from "@/pages/Operations/ConsignedWork/ConsignedWorkPage";
import { ConsignmentDispatchesPage } from "@/pages/Operations/ConsignmentDispatches/ConsignmentDispatchesPage";
import { ReadyWorksPage } from "@/pages/Operations/ReadyWorks/ReadyWorksPage";
import { IncomingDocumentDetailPage } from "@/pages/Operations/GelenBelgeler/GelenBelgeDetailPage";
import { SenderTemplatesPage } from "@/pages/Operations/GelenBelgeler/GonderenSablonlariPage";
import { TeachTemplatePage } from "@/pages/Operations/GelenBelgeler/tanit/TanitPage";
import { TeachStartPage } from "@/pages/Operations/GelenBelgeler/tanit/TanitStartPage";
import { CustomerDefaultsPage } from "@/pages/Operations/GelenBelgeler/MusteriVarsayilanUrunleriPage";
import { CarilerPage } from "@/pages/Definitions/CarilerPage";
import { CariRecordPage } from "@/pages/Definitions/cariler/CariRecordPage";
import { LegacyCariRedirect } from "@/pages/Definitions/cariler/LegacyCariRedirect";
import { FinanceHubPage } from "@/pages/Finance/FinanceHubPage";
import { CariPage } from "@/pages/Finance/CariPage";
import { InvoicesPage } from "@/pages/Finance/InvoicesPage";
import { PaymentsPage } from "@/pages/Finance/PaymentsPage";
import { AccountsPage } from "@/pages/Finance/AccountsPage";
import { CashTransactionsPage } from "@/pages/Finance/CashTransactions/CashTransactionsPage";
import { ExpenseSummaryPage } from "@/pages/Reports/Finance/ExpenseSummaryPage";
import { MachineStopsReportPage } from "@/pages/Reports/Production/MachineStopsReportPage";
import { RatesPage } from "@/pages/Finance/RatesPage";
// Paket C (2026-08-14) — hepsi NAMED export; default import boş ekran verir.
import { ChequesPage } from "@/pages/Finance/Cheques/ChequesPage";
import { AllocationsPage } from "@/pages/Finance/Allocations/AllocationsPage";
import { PeriodClosePage } from "@/pages/Finance/PeriodClose/PeriodClosePage";
import { MaliyetReportsHubPage } from "@/pages/Reports/Maliyet/MaliyetReportsHubPage";
import { WeavingEfficiencyPage } from "@/pages/Reports/Maliyet/WeavingEfficiencyPage";
import { ProfitabilityReportPage } from "@/pages/Reports/Maliyet/ProfitabilityReportPage";
import { KarnePage } from "@/pages/Reports/Dokuma/KarnePage";
import { LeventBitisTahminiPage } from "@/pages/Reports/Dokuma/LeventBitisTahminiPage";
import { DenyeSapmaPage } from "@/pages/Reports/Dokuma/DenyeSapmaPage";
import { DevereciKarnesiPage } from "@/pages/Reports/Dokuma/DevereciKarnesiPage";
import { MakineKarnesiPage } from "@/pages/Reports/Dokuma/MakineKarnesiPage";
import { CashBookPage } from "@/pages/Reports/Finance/CashBookPage";
import { VatSummaryPage } from "@/pages/Reports/Finance/VatSummaryPage";
import { FxDiffPage } from "@/pages/Reports/Finance/FxDiffPage";
// Paket D (2026-08-14) — hepsi NAMED export.
import { YarnStockPage } from "@/pages/Operations/Yarn/YarnStockPage";
import { YarnAtSubcontractorPage } from "@/pages/Operations/YarnAtSubcontractor/YarnAtSubcontractorPage";
import { WeavingOrdersPage } from "@/pages/Operations/WeavingOrders/WeavingOrdersPage";
import { DokumaIsEmriOlusturPage } from "@/pages/Operations/WeavingOrders/templates/DokumaIsEmriOlusturPage";
import { LoomLoadPage } from "@/pages/Operations/LoomLoad/LoomLoadPage";
import { ShiftDefinitionsPage } from "@/pages/ShiftDefinitions/ShiftDefinitionsPage";
import { LoomAlarmDutyPage } from "@/pages/LoomAlarmDuty/LoomAlarmDutyPage";
import { MachineCollectorsPage } from "@/pages/MachineCollectors/MachineCollectorsPage";
import { MachineStopCodeMapsPage } from "@/pages/MachineStopCodeMaps/MachineStopCodeMapsPage";
import { MachineStopsPage } from "@/pages/Operations/MachineStops/MachineStopsPage";
import { WeavingFloorPage } from "@/pages/Operations/WeavingFloor/WeavingFloorPage";
import { LoomAlarmsPage } from "@/pages/Operations/LoomAlarms/LoomAlarmsPage";
import { LoomAlarmDetailPage } from "@/pages/Operations/LoomAlarms/LoomAlarmDetailPage";
import { WarpBeamsPage } from "@/pages/Operations/WarpBeams/WarpBeamsPage";
import { WarpPlanPage } from "@/pages/Operations/WarpPlan/WarpPlanPage";
import { WarpingOrdersPage } from "@/pages/Operations/WarpingOrders/WarpingOrdersPage";
import { WarpingOrderPage } from "@/pages/Operations/WarpingOrders/WarpingOrderPage";
import { WarpingReceiveDocsPage } from "@/pages/Operations/WarpingReceiveDocs/WarpingReceiveDocsPage";
import { WarpingReceiveDocPage } from "@/pages/Operations/WarpingReceiveDocs/WarpingReceiveDocPage";
import { PurchaseOrdersPage } from "@/pages/Operations/PurchaseOrders/PurchaseOrdersPage";
import { ItemPricesPage } from "@/pages/Definitions/ItemPrices/ItemPricesPage";
import { ServicePricesPage } from "@/pages/Definitions/ServicePrices/ServicePricesPage";
import { ServicesPage } from "@/pages/Definitions/Services/ServicesPage";
import { WarehouseTransfersPage } from "@/pages/Operations/WarehouseTransfers/WarehouseTransfersPage";
// Paket J2 #19 (2026-08-15) — NAMED export; default import boş ekran verir.
import { StockCountsPage } from "@/pages/Operations/StockCounts/StockCountsPage";
import { LabTestsPage } from "@/pages/Quality/LabTests/LabTestsPage";
import { InspectionsPage } from "@/pages/Quality/Inspections/InspectionsPage";
import { CertificatesPage } from "@/pages/Quality/Certificates/CertificatesPage";
import { CostHubPage } from "@/pages/Cost/CostHubPage";
import { QualityHubPage } from "@/pages/Quality/QualityHubPage";
import { DocumentsHubPage } from "@/pages/Documents/DocumentsHubPage";
import { ParametersPage as CostParametersPage } from "@/pages/Cost/Parameters/ParametersPage";
import { InputPricesPage } from "@/pages/Cost/InputPrices/InputPricesPage";
import { costInputTabPath } from "@/pages/Cost/InputPrices/tabs-config";
import { MachineRatesPage as CostMachineRatesPage } from "@/pages/Cost/MachineRates/MachineRatesPage";
import { CostItemsPage } from "@/pages/Cost/Items/CostItemsPage";
import { CostItemDetailPage } from "@/pages/Cost/Items/CostItemDetailPage";
import { CalculatorPage as CostCalculatorPage } from "@/pages/Cost/Calculator/CalculatorPage";
import { QuotesPage } from "@/pages/Cost/Quotes/QuotesPage";
import { PriceListsPage } from "@/pages/Cost/PriceLists/PriceListsPage";
import { PriceListDetailPage } from "@/pages/Cost/PriceLists/PriceListDetailPage";
import { QuoteNewPage } from "@/pages/Cost/Quotes/QuoteNewPage";
import { QuoteDetailPage } from "@/pages/Cost/Quotes/QuoteDetailPage";
import { YarnNeedPage } from "@/pages/Cost/YarnNeed/YarnNeedPage";
import { InspectionRulesPage } from "@/pages/Quality/InspectionRules/InspectionRulesPage";
import { StockCountDetailPage } from "@/pages/Operations/StockCounts/StockCountDetailPage";
import { RoutesPage } from "@/pages/Routes/RoutesPage";
import { ProductRecipesPage } from "@/pages/ProductRecipes/ProductRecipesPage";
import { FabricPropertiesPage } from "@/pages/FabricProperties/FabricPropertiesPage";
import { SubcontractorCategoriesPage } from "@/pages/SubcontractorCategories/SubcontractorCategoriesPage";
import { StationCapabilitiesPage } from "@/pages/StationCapabilities/StationCapabilitiesPage";
import { SystemHubPage } from "@/pages/System/SystemHubPage";
import { ModuleProfilePage } from "@/pages/System/ModuleProfile/ModuleProfilePage";
import { MenuLayoutPage } from "@/pages/System/MenuLayout/MenuLayoutPage";
import { ActivityPage } from "@/pages/System/Activity/ActivityPage";
import { PrintHistoryPage } from "@/pages/System/PrintHistory/PrintHistoryPage";
import { SettingsSurfacePage } from "@/pages/GeneralSettings/SettingsSurfacePage";
import { screenTitle } from "@/components/layout/screen-title";
import { LegacySettingsRedirect } from "@/pages/GeneralSettings/LegacySettingsRedirect";
import { FeatureFlagsPage } from "@/pages/GeneralSettings/FeatureFlagsPage";
import { NumberingPage } from "@/pages/GeneralSettings/Numbering/NumberingPage";
import { UpdatesPage } from "@/pages/System/Updates/UpdatesPage";
import { LicensePage } from "@/pages/System/License/LicensePage";
import { ErrorReportsPage } from "@/pages/System/ErrorReports/ErrorReportsPage";
import { AboutPage } from "@/pages/System/About/AboutPage";
import { SystemEventsPage } from "@/pages/System/Events/SystemEventsPage";
import { ActivityArchivePage } from "@/pages/System/Archive/ActivityArchivePage";
import { ArchiveSearchPage } from "@/pages/System/Archive/ArchiveSearchPage";
import RollArchivePage from "@/pages/System/RollArchivePage";
import { ServerStatusPage } from "@/pages/System/ServerStatus/ServerStatusPage";
import { ClientsPage } from "@/pages/System/Clients/ClientsPage";
import { PerfPage } from "@/pages/System/Perf/PerfPage";
import { WorkSessionsPage } from "@/pages/System/WorkSessions/WorkSessionsPage";
import { DataImportPage } from "@/pages/System/DataImport/DataImportPage";
import { DuplicatesPage } from "@/pages/System/Duplicates/DuplicatesPage";
import { BackupsPage } from "@/pages/System/Backups/BackupsPage";
import { DbRestorePage } from "@/pages/System/DbRestore/DbRestorePage";
import { ReadOnlyDbPage } from "@/pages/System/ReadOnlyDb/ReadOnlyDbPage";
import { LabelStudioPage } from "@/pages/LabelTemplates/editor/LabelStudioPage";
import { LegacyLabelStudioRedirect } from "@/pages/LabelTemplates/studio-path";
import { DocumentTemplatesPage } from "@/pages/Definitions/DocumentTemplatesPage";
import { FreeDocumentsPage } from "@/pages/FreeDocuments/FreeDocumentsPage";
import { TravelerCardSettingsPage } from "@/pages/Definitions/TravelerCardSettingsPage";
import { TravelerCardStudioPage } from "@/pages/Definitions/TravelerCardStudio/TravelerCardStudioPage";
import { DocumentDesignerPage } from "@/pages/Definitions/DocumentDesigner/DocumentDesignerPage";
import { DevicesPage } from "@/pages/Devices/DevicesPage";
import { DeviceDetailPage } from "@/pages/Devices/detail/DeviceDetailPage";
import { OperationsHubPage } from "@/pages/Operations/OperationsHubPage";
import { ReportsHubPage } from "@/pages/Reports/ReportsHubPage";
import { V2_KEYS_WITH_OWN_PAGE, reportV2Routes } from "@/pages/Reports/_v2/routes";
import { customReportRoutes } from "@/pages/Reports/_v2/custom/routes";
import { TravelerTracePage } from "@/pages/Reports/Production/TravelerTracePage";
import { BatchTracePage } from "@/pages/Reports/Production/BatchTracePage";
import { AuditReportsHubPage } from "@/pages/Reports/Audit/AuditReportsHubPage";
import { SystemLogSummaryPage } from "@/pages/Reports/Audit/SystemLogSummaryPage";
import { UserActivityPage } from "@/pages/Reports/Audit/UserActivityPage";
import { OrdersPage } from "@/pages/Operations/Orders/OrdersPage";
import { OperasyonMerkeziPage } from "@/pages/Operations/OperasyonMerkezi/OperasyonMerkeziPage";
import { OrderRecordPage } from "@/pages/Operations/Orders/record/OrderRecordPage";
import { AllocationRepairPage } from "@/pages/Operations/AllocationRepair/AllocationRepairPage";
import { WorkOrdersPage } from "@/pages/Operations/WorkOrders/WorkOrdersPage";
import { WorkOrderEventsPage } from "@/pages/Operations/WorkOrderEvents/WorkOrderEventsPage";
import { WorkOrderDetailPage } from "@/pages/Operations/WorkOrders/WorkOrderDetailPage";
import { WorkOrderFormPage } from "@/pages/Operations/WorkOrders/WorkOrderFormPage";
import { IsEmirleriPage } from "@/pages/IsEmirleri/list/IsEmirleriPage";
import { IsEmriOlusturPage } from "@/pages/IsEmirleri/create/IsEmriOlusturPage";
import { AnaIsEmriDetayPage } from "@/pages/IsEmirleri/detail/AnaIsEmriDetayPage";
import { RollsPage } from "@/pages/Operations/Rolls/RollsPage";
import { KursunDagitimPage } from "@/pages/Operations/KursunDagitim/KursunDagitimPage";
import { MeterDeviationsPage } from "@/pages/Operations/KursunMeterDeviations/MeterDeviationsPage";
import { FasonCockpitPage } from "@/pages/Operations/FasonCockpit/FasonCockpitPage";
import { ProductBalancePage } from "@/pages/Operations/ProductBalance/ProductBalancePage";
import { ShipmentsPage } from "@/pages/Operations/Shipments/ShipmentsPage";
import { ShipmentDetailPage } from "@/pages/Operations/Shipments/detail/ShipmentDetailPage";
import { DirectShipmentDetailPage } from "@/pages/Operations/Shipments/detail/DirectShipmentDetailPage";
import { SackStorePage } from "@/pages/Operations/SackStore/SackStorePage";
import { SackContentEditPage } from "@/pages/Operations/SackContentEdit/SackContentEditPage";
import { RelabelStationPage } from "@/pages/Operations/RelabelStation/RelabelStationPage";
import { AccountingDispatchPage } from "@/pages/Operations/AccountingDispatch/AccountingDispatchPage";
import { KartelaPage } from "@/pages/Operations/Kartela/KartelaPage";
import { ReturnsPage } from "@/pages/Operations/Returns/ReturnsPage";
import { EIrsaliyeRecordsPage } from "@/pages/Operations/Shipments/eirsaliye/EIrsaliyeRecordsPage";

/**
 * Uygulama içeriği rotaları (kabuk/sekme şeridi hariç). Hem dış HashRouter'ın
 * hem de her sekmenin kendi memory router'ı bu listeyi `/` layout'u altında
 * kullanır — böylece her sekme izole bir konum/searchParams/geçmiş yaşar.
 *
 * `requirePermission` gating'i burada kalır; canEnterApp gate'i dış kabukta
 * (AppShell'i saran ProtectedRoute) yapılır.
 */
export const contentRoutes: RouteObject[] = [
  { index: true, element: <DashboardPage /> },
  { path: "settings", element: <SettingsPage /> },
  { path: "settings/notifications", element: <NotificationSettingsPage /> }, // bildirim: kişisel tercih, kapısız (bayrak kapalıysa sayfa söyler)
  // Kapısız: sürüm notlarını operatör de okur (`system/*` altı `admin:settings` ister).
  { path: "release-notes", element: <ReleaseNotesPage /> },
  // Kapısız: kullanıcı yalnız KENDİ talebini görür (kimlik oturumdan, süzme sunucuda); firma kapsamını backend
  // `admin:settings` ile kapılar. Etkili Destek kapalıyken sayfa istek atmaz, "kapalı" kutusu çizer (`DestekPage`).
  { path: "destek", element: <DestekPage /> },
  { path: "notifications", element: <NotificationsPage /> }, // bildirim: kişisel, kapısız (bayrak kapalıysa sayfa söyler)
  { path: "forbidden", element: <ForbiddenPage /> },

  // Tanımlar — hub sayfası ve alt sayfalar.
  // K-A7 fix: rotalar tile-config izinleriyle korunur (URL ile direkt gidilince
  // izinsiz kullanıcı 403 toast yığını yerine net "yetki yok" ekranı görür).
  { path: "definitions", element: <DefinitionsHubPage /> },
  {
    path: "definitions/items",
    element: (
      <ProtectedRoute requirePermission="item:read">
        <ItemsPage />
      </ProtectedRoute>
    ),
  },
  {
    // K7/K8: ürün kartının sınıflama listeleri — karo izniyle BİREBİR (item:read; yazma sayfada item:write).
    path: "definitions/fabric-types",
    element: (
      <ProtectedRoute requirePermission="item:read">
        <FabricTypesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/fiber-types",
    element: (
      <ProtectedRoute requirePermission="item:read">
        <FiberTypesPage />
      </ProtectedRoute>
    ),
  },
  {
    // Vardiya Tanımları — karo izniyle BİREBİR; modül kapısı backend + ROUTE_MODULE.
    path: "definitions/shift-definitions",
    element: (
      <ProtectedRoute requirePermission="loom:spec-manage">
        <ShiftDefinitionsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Alarm Sorumluları — karo izniyle BİREBİR; modül kapısı backend (tezgah + alarm bayrağı) + ROUTE_MODULE.
    path: "definitions/loom-alarm-duty",
    element: (
      <ProtectedRoute requirePermission="loom:spec-manage">
        <LoomAlarmDutyPage />
      </ProtectedRoute>
    ),
  },
  {
    // Makine Kartları — karo izniyle BİREBİR; modül kapısı backend (tezgah) + ROUTE_MODULE.
    path: "definitions/machine-collectors",
    element: (
      <ProtectedRoute requirePermission="loom:spec-manage">
        <MachineCollectorsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Duruş Kodu Eşleme — karo izniyle BİREBİR; modül kapısı backend (tezgah) + ROUTE_MODULE.
    path: "definitions/machine-stop-codes",
    element: (
      <ProtectedRoute requirePermission="loom:spec-manage">
        <MachineStopCodeMapsPage />
      </ProtectedRoute>
    ),
  },
  // T1/T9: eski Müşteriler / Fason Firmalar → tek Cariler ekranı (izin kapısı hedef route'ta).
  { path: "definitions/customers", element: <LegacyCariRedirect screen="customers" /> },
  {
    path: "definitions/stations",
    element: (
      <ProtectedRoute requirePermission="station:read">
        <ProductionStationsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/machines",
    element: (
      <ProtectedRoute requirePermission="station:read">
        <MachinesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/peripherals",
    element: (
      <ProtectedRoute requirePermission="station:read">
        <PeripheralDevicesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/labels",
    element: (
      // Karo (Definitions/tile-config "labels") ile AYNI liste — ayrışırsa kart
      // görünür, tıklayınca /forbidden.
      <ProtectedRoute requireAnyPermission={["station:read", "label-template:read"]}>
        <EtiketlerPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/routes",
    element: (
      <ProtectedRoute requirePermission="station:read">
        <RoutesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/product-recipes",
    element: (
      <ProtectedRoute requirePermission="station:read">
        <ProductRecipesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/reason-presets",
    element: (
      <ProtectedRoute requirePermission="roll:read">
        <ReasonPresetsPage />
      </ProtectedRoute>
    ),
  },
  {
    // ⚠️ İzin karo ile BİREBİR (`Definitions/tile-config.ts` → `sack-tags`):
    // ayrışırsa kullanıcı kartı görür, tıklar, /forbidden'a düşer. Düzenleme
    // ayrıca `shipping:write` ister ve o kontrol sayfanın İÇİNDE yapılır.
    path: "definitions/sack-tags",
    element: (
      <ProtectedRoute requirePermission="shipping:read">
        <SackTagsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/defect-types",
    element: (
      <ProtectedRoute requirePermission="quality:read">
        <DefectTypesPage />
      </ProtectedRoute>
    ),
  },
  {
    // ÇÖZGÜ KARTLARI (devere modülü) — modül kapalıyken karo çizilmez ve uçlar
    // 403 verir; route guard'ı İZİN sorusunu cevaplar (iki ayrı kapı).
    path: "definitions/warp-specs",
    element: (
      <ProtectedRoute requirePermission="warpspec:read">
        <WarpSpecsPage />
      </ProtectedRoute>
    ),
  },
  {
    // LEVENT GÖVDELERİ (devere ek B4) — karo izniyle BİREBİR (`beam-body:read`); modül kapısı ROUTE_MODULE (devere),
    // ayar kapısı (`devere.beamBodyMode`) sayfa içinde `BeamBodyModeGate`; yazma `PermissionGate`.
    path: "definitions/beam-bodies",
    element: (
      <ProtectedRoute requirePermission="beam-body:read">
        <BeamBodiesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/beam-bodies/:id",
    element: (
      <ProtectedRoute requirePermission="beam-body:read">
        <BeamBodyPage />
      </ProtectedRoute>
    ),
  },
  {
    // DESEN KARTLARI (dokuma modülü, SY-A3) — karo ile aynı izin; modül kapısı ROUTE_MODULE'dan.
    path: "definitions/weave-designs",
    element: (
      <ProtectedRoute requirePermission="warpspec:read">
        <WeaveDesignsPage />
      </ProtectedRoute>
    ),
  },
  {
    // TAHAR PLANLARI (T1) — karo ile aynı izin; modül kapısı ROUTE_MODULE'dan.
    path: "definitions/drawing-in-plans",
    element: (
      <ProtectedRoute requirePermission="warpspec:read">
        <DrawingInPlansPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/weave-designs/:id",
    element: (
      <ProtectedRoute requirePermission="warpspec:read">
        <WeaveDesignDetailPage />
      </ProtectedRoute>
    ),
  },
  {
    // ATKI KARTLARI (B19) — karo izniyle birebir; modül kapısı ROUTE_MODULE (dokuma).
    path: "definitions/weft-specs",
    element: (
      <ProtectedRoute requirePermission="warpspec:read">
        <WeftSpecsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/quality-grades",
    element: (
      <ProtectedRoute requirePermission="quality:read">
        <QualityGradesPage />
      </ProtectedRoute>
    ),
  },
  {
    // Y7 fix: backend color.routes property:read ister — rota da aynı izinle korunur.
    path: "definitions/colors",
    element: (
      <ProtectedRoute requirePermission="property:read">
        <ColorsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/return-reasons",
    element: (
      <ProtectedRoute requirePermission="return:read">
        <ReturnReasonsPage />
      </ProtectedRoute>
    ),
  },
  // ── ÖN MUHASEBE ────────────────────────────────────────────────────────
  // ⚠️ Route izni ile hub karosunun `permissionAny` listesi AYNI olmalı
  // (Finance/tile-config.ts) — ayrışırsa kart görünür, tıklanır, /forbidden.
  // Modülün GÖRÜNÜRLÜK kapısı ise bayrak: menü satırı `financeEnabled`
  // olmadan çizilmez ve backend her ucu 403'ler.
  {
    path: "finance",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <FinanceHubPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "finance/cari",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <CariPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "finance/invoices",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <InvoicesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "finance/payments",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <PaymentsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "finance/accounts",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <AccountsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Kasanın KENDİ defteri (carisiz masraf/gelir/virman/açılış). İzin
    // `finance:read` — karo (Finance/tile-config) ile BİREBİR aynı; yazma
    // (`finance:payment`) sayfa İÇİNDE `PermissionGate` ile ayrılır, route'a
    // konsaydı kayıtları görmesi gereken kişi ekrandan tamamen dışarıda kalırdı.
    path: "finance/cash-transactions",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <CashTransactionsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "finance/rates",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <RatesPage />
      </ProtectedRoute>
    ),
  },
  // ── Paket C (2026-08-14) ──────────────────────────────────────────────────
  // ⚠️ İzin `finance:read` — karo listesiyle (Finance/tile-config) BİREBİR aynı.
  // Yazma yetkileri (finance:cheque · finance:payment · finance:close) sayfanın
  // İÇİNDE `PermissionGate` ile ayrılır: route'a yazma iznini koymak, kayıtları
  // görmesi gereken muhasebeciyi ekrandan tamamen dışarıda bırakırdı.
  {
    path: "finance/cheques",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <ChequesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "finance/allocations",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <AllocationsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "finance/period-close",
    element: (
      <ProtectedRoute requirePermission="finance:read">
        <PeriodClosePage />
      </ProtectedRoute>
    ),
  },
  {
    // Birleşik cari görünümü — karo (Definitions/tile-config) ile AYNI izin listesi.
    path: "definitions/cariler",
    element: (
      <ProtectedRoute requireAnyPermission={["customer:read", "subcontractor:read"]}>
        <CarilerPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/cariler/:id",
    element: (
      <ProtectedRoute requireAnyPermission={["customer:read", "subcontractor:read"]}>
        <CariRecordPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/goods-receipts",
    element: (
      <ProtectedRoute requirePermission="goods-receipt:read">
        <GoodsReceiptsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Sarf stoğu (kuşak / kurşun şeridi) — karo ile AYNI izin; backend ucu goods-receipt:read|write + ticaret.
    path: "operations/sarf-stogu",
    element: (
      <ProtectedRoute requirePermission="goods-receipt:read">
        <ConsumableStockPage />
      </ProtectedRoute>
    ),
  },
  // Sevke Hazır İşler (D4-J3) — çekirdek sevkiyat ekranı (modül kapısı yok); karo ile AYNI izin.
  {
    path: "operations/sevke-hazir-isler",
    element: (
      <ProtectedRoute requirePermission="shipping:read">
        <ReadyWorksPage />
      </ProtectedRoute>
    ),
  },
  // İçerideki İşler (P1a) — modül kapısı `ROUTE_MODULE` (`emanetEnabled`); karo ile AYNI izin.
  {
    path: "operations/icerideki-isler",
    element: (
      <ProtectedRoute requirePermission="roll:read">
        <ConsignedWorkPage />
      </ProtectedRoute>
    ),
  },
  // Emanet Çıkış (F5/P3) — modül kapısı `ROUTE_MODULE` (`emanetEnabled`); karo ile AYNI izin.
  {
    path: "operations/emanet-cikis",
    element: (
      <ProtectedRoute requirePermission="consignment:read">
        <ConsignmentDispatchesPage />
      </ProtectedRoute>
    ),
  },
  // Gelen belge (Gülkesim OCR D5) — modül kapısı `ROUTE_MODULE` (`gelenBelgeEnabled`); karo ile AYNI izin.
  {
    path: "operations/gelen-belgeler",
    element: (
      <ProtectedRoute requirePermission="gelen-belge:read">
        <IncomingDocumentsPage />
      </ProtectedRoute>
    ),
  },
  // E2: gönderen şablonları — statik segment `:id`den önce eşleşir; karo ile AYNI izin.
  {
    path: "operations/gelen-belgeler/sablonlar",
    element: (
      <ProtectedRoute requirePermission="gelen-belge:template">
        <SenderTemplatesPage />
      </ProtectedRoute>
    ),
  },
  // E4b: müşteri varsayılan ürünleri — statik segment `:id`den önce; karo ile AYNI izin.
  // Yol yazısı `GelenBelgeler/paths.ts` CUSTOMER_DEFAULTS_PATH ile eşit kalır (bekçi `__tests__/paths.test.ts`).
  {
    path: "operations/gelen-belgeler/varsayilan-urunler",
    element: (
      <ProtectedRoute requirePermission="gelen-belge:template">
        <CustomerDefaultsPage />
      </ProtectedRoute>
    ),
  },
  // K30-T: "Belge Tanıt" girişi (yükle → okununca tanıtma) — statik segment `:id`den önce; karo ile AYNI izin; yol TEACH_START_PATH.
  {
    path: "operations/gelen-belgeler/tanit",
    element: (
      <ProtectedRoute requirePermission="gelen-belge:template">
        <TeachStartPage />
      </ProtectedRoute>
    ),
  },
  // S1b: belge tipi tanıtma — `:id` gelen belge; yol yazısı `GelenBelgeler/paths.ts` TEACH_ROUTE ile eşit (paths.test.ts).
  {
    path: "operations/gelen-belgeler/:id/tanit",
    element: (
      <ProtectedRoute requirePermission="gelen-belge:template">
        <TeachTemplatePage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/gelen-belgeler/:id",
    element: (
      <ProtectedRoute requirePermission="gelen-belge:read">
        <IncomingDocumentDetailPage />
      </ProtectedRoute>
    ),
  },
  // ── Paket D (2026-08-14) ──────────────────────────────────────────────────
  // İzinler backend'le BİREBİR: yarn.routes `/stocks` → `warehouse:read`,
  // purchase-order.routes okuma → `purchase-order:read` (yazma ucu `:write`,
  // ikisinden biri ekranı açar), item-price.routes okuma → `item:read`.
  // Karo listeleriyle de aynı; ayrışırsa kullanıcı karoyu görür, tıklar ve
  // /forbidden'a düşer (bu projede yaşanmış bir sapma).
  {
    path: "operations/yarn-stock",
    element: (
      <ProtectedRoute requirePermission="warehouse:read">
        <YarnStockPage />
      </ProtectedRoute>
    ),
  },
  {
    // Fasondaki İplik (devere D6c) — karo izniyle BİREBİR (`warping-order:read`); salt okuma.
    path: "operations/fasondaki-iplik",
    element: (
      <ProtectedRoute requirePermission="warping-order:read">
        <YarnAtSubcontractorPage />
      </ProtectedRoute>
    ),
  },
  {
    // Dokuma İşleri — karo izniyle BİREBİR (`weavingorder:read`); yazma ekran
    // içinde `PermissionGate`. Modül kapısı backend'de (`requireDokumaEnabled`).
    path: "operations/weaving-orders",
    element: (
      <ProtectedRoute requirePermission="weavingorder:read">
        <WeavingOrdersPage />
      </ProtectedRoute>
    ),
  },
  {
    // "Dokuma İş Emri oluştur" (İE ayrımı 2026-11-23) — karo `weaving-order-create` izniyle BİREBİR (`weavingorder:write`);
    // modül kapısı `ROUTE_MODULE` (`operations/weaving-orders` → dokumaEnabled) + backend `requireDokumaEnabled`.
    path: "operations/weaving-orders/new",
    element: (
      <ProtectedRoute requirePermission="weavingorder:write">
        <DokumaIsEmriOlusturPage />
      </ProtectedRoute>
    ),
  },
  {
    // Tezgâh Yükü (SY-3 L2, salt okuma) — karo izniyle BİREBİR (`weavingorder:read`); modül kapısı backend
    // `requireDokumaEnabled` + `ROUTE_MODULE` (`dokumaEnabled`).
    path: "operations/loom-load",
    element: (
      <ProtectedRoute requirePermission="weavingorder:read">
        <LoomLoadPage />
      </ProtectedRoute>
    ),
  },
  {
    // Tezgah Duruşları — karo `permissionAny` ile BİREBİRDİR; eylemler ekran içinde
    // `PermissionGate` (classify · manual-entry). Modül kapısı backend + ROUTE_MODULE.
    path: "operations/machine-stops",
    element: (
      <ProtectedRoute requireAnyPermission={["loom:manual-entry", "loom:classify"]}>
        <MachineStopsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Tezgah Salonu — karo izniyle BİREBİR (`loom:live-view`); modül kapısı backend
    // `requireTezgahEnabled` + `ROUTE_MODULE` (`tezgahEnabled`).
    path: "operations/weaving-floor",
    element: (
      <ProtectedRoute requirePermission="loom:live-view">
        <WeavingFloorPage />
      </ProtectedRoute>
    ),
  },
  {
    // Tezgah Alarmları — karo izniyle BİREBİR (`loom:alarm-view`); eylemler sayfa içinde izinle
    // (`loom:alarm-ack` · `loom:alarm-escalation`). Modül kapısı `ROUTE_MODULE` (`tezgahEnabled`);
    // alarm bayrağı kapalıyken backend 403 `LOOM_ALARM_DISABLED` → sayfa "kapalı" der.
    path: "operations/loom-alarms",
    element: (
      <ProtectedRoute requirePermission="loom:alarm-view">
        <LoomAlarmsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Alarm sayfası — zil, liste ve Tezgah Salonu buraya açar (tasarım §A.7).
    path: "operations/loom-alarms/:id",
    element: (
      <ProtectedRoute requirePermission="loom:alarm-view">
        <LoomAlarmDetailPage />
      </ProtectedRoute>
    ),
  },
  {
    // Leventler — karo izniyle BİREBİR (`warpbeam:read`); yazma/iptal ekran içinde `PermissionGate`.
    path: "operations/warp-beams",
    element: (
      <ProtectedRoute requirePermission="warpbeam:read">
        <WarpBeamsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Çözgü Hesabı (fason devere D3) — karo izniyle BİREBİR (`warpspec:read`); yazmaz.
    path: "operations/cozgu-hesabi",
    element: (
      <ProtectedRoute requirePermission="warpspec:read">
        <WarpPlanPage />
      </ProtectedRoute>
    ),
  },
  {
    // Fason Devere Siparişleri (devere D6a) — karo izniyle BİREBİR (`warping-order:read`); yazma ekran içinde `PermissionGate`.
    path: "operations/fason-devere",
    element: (
      <ProtectedRoute requirePermission="warping-order:read">
        <WarpingOrdersPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/fason-devere/:id",
    element: (
      <ProtectedRoute requirePermission="warping-order:read">
        <WarpingOrderPage />
      </ProtectedRoute>
    ),
  },
  {
    // Devere Dönüş Kabulleri (devere ek E2) — karo izniyle BİREBİR (`warping-order:read`); kabul ekran içinde `PermissionGate`.
    path: "operations/devere-donus",
    element: (
      <ProtectedRoute requirePermission="warping-order:read">
        <WarpingReceiveDocsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/devere-donus/:id",
    element: (
      <ProtectedRoute requirePermission="warping-order:read">
        <WarpingReceiveDocPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/purchase-orders",
    element: (
      <ProtectedRoute requireAnyPermission={["purchase-order:read", "purchase-order:write"]}>
        <PurchaseOrdersPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/services",
    element: (
      <ProtectedRoute requirePermission="item:read">
        <ServicesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/service-prices",
    element: (
      <ProtectedRoute requirePermission="item:read">
        <ServicePricesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/item-prices",
    element: (
      <ProtectedRoute requirePermission="item:read">
        <ItemPricesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/warehouse-transfers",
    element: (
      <ProtectedRoute requirePermission="warehouse:transfer">
        <WarehouseTransfersPage />
      </ProtectedRoute>
    ),
  },
  {
    // UX-2 K1: Kalite Güvence kökü — modül kapısı `route-modules.ts`ten (kaliteGuvenceEnabled); izin karolardan birini açabilen.
    path: "quality",
    element: (
      <ProtectedRoute requireAnyPermission={QUALITY_HUB_ACCESS}>
        <QualityHubPage />
      </ProtectedRoute>
    ),
  },
  {
    // UX-2 K2: Belgeler kökü — yalnız karo sayfası; belge ekranlarının adresleri `/definitions/...` olarak kalır.
    path: "documents",
    element: (
      <ProtectedRoute requireAnyPermission={DOCUMENTS_HUB_ACCESS}>
        <DocumentsHubPage />
      </ProtectedRoute>
    ),
  },
  {
    // K4P-PANEL — modül kapısı `route-modules.ts`ten; izin backend'le birebir (`quality-inspection.routes.ts`).
    path: "quality/inspections",
    element: (
      <ProtectedRoute requirePermission="inspection:read">
        <InspectionsPage />
      </ProtectedRoute>
    ),
  },
  {
    // K4P-LAB — modül kapısı `route-modules.ts` eşlemesinden (kaliteGuvenceEnabled); izin backend'le birebir.
    path: "quality/lab-tests",
    element: (
      <ProtectedRoute requirePermission="labtest:read">
        <LabTestsPage />
      </ProtectedRoute>
    ),
  },
  {
    // K4P-SERT — modül kapısı `route-modules.ts`ten; izin backend'le birebir (`certificate.routes.ts`).
    path: "quality/certificates",
    element: (
      <ProtectedRoute requirePermission="certificate:read">
        <CertificatesPage />
      </ProtectedRoute>
    ),
  },
  // ── MALİYET & TEKLİF (MAL-3) — modül kapısı `route-modules.ts`ten (maliyetEnabled); izin karo
  // (`pages/Cost/tile-config.ts`) ve backend `cost.routes.ts` okuma uçlarıyla birebir (`cost:read`).
  // Yazma (`cost:write` · `cost:settings`) sayfa İÇİNDE PermissionGate. Hub'a maliyet, teklif ya da fiyat listesi
  // okuyan girer (MAL-5: satış rolü maliyet görmeden teklif açar); hub karoları kendi izniyle süzülür.
  {
    path: "cost",
    element: (
      <ProtectedRoute requireAnyPermission={["cost:read", "quote:read", "price-list:read", "report:yarn-need"]}>
        <CostHubPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/parameters",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <CostParametersPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/input-prices",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <InputPricesPage />
      </ProtectedRoute>
    ),
  },
  // M6: dört girdi listesi "Girdi Fiyatları" sekmelerine taşındı; eski bağlantılar ilgili sekmeye.
  { path: "cost/yarn-prices", element: <Navigate to={costInputTabPath("yarn")} replace /> },
  { path: "cost/finishing-rates", element: <Navigate to={costInputTabPath("finishing")} replace /> },
  { path: "cost/formulas", element: <Navigate to={costInputTabPath("formulas")} replace /> },
  { path: "cost/consumable-norms", element: <Navigate to={costInputTabPath("norms")} replace /> },
  {
    path: "cost/machine-rates",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <CostMachineRatesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/items",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <CostItemsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/items/:itemId",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <CostItemDetailPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/calculator",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <CostCalculatorPage />
      </ProtectedRoute>
    ),
  },
  // Teklifler (MAL-5) — okuma `quote:read` (backend `quote.routes.ts` GET); yazma/dönüştürme sayfa İÇİNDE.
  {
    path: "cost/quotes",
    element: (
      <ProtectedRoute requirePermission="quote:read">
        <QuotesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/quotes/new",
    element: (
      <ProtectedRoute requirePermission="quote:write">
        <QuoteNewPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/quotes/:id",
    element: (
      <ProtectedRoute requirePermission="quote:read">
        <QuoteDetailPage />
      </ProtectedRoute>
    ),
  },
  // Fiyat listeleri (MAL-5) — okuma `price-list:read` (backend `price-list.routes.ts` GET); yazma sayfa İÇİNDE.
  {
    path: "cost/price-lists",
    element: (
      <ProtectedRoute requirePermission="price-list:read">
        <PriceListsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "cost/price-lists/:id",
    element: (
      <ProtectedRoute requirePermission="price-list:read">
        <PriceListDetailPage />
      </ProtectedRoute>
    ),
  },
  // İplik ihtiyaç planı (MAL-7) — backend `maliyet.report.routes.ts` ile aynı izin (`report:yarn-need`); tutar yok.
  {
    path: "cost/yarn-need",
    element: (
      <ProtectedRoute requirePermission="report:yarn-need">
        <YarnNeedPage />
      </ProtectedRoute>
    ),
  },
  {
    // K4P-TANIM — modül kapısı `route-modules.ts`ten; okuma izni backend'le birebir (`four-point-rule.routes.ts`).
    path: "quality/inspection-rules",
    element: (
      <ProtectedRoute requirePermission="inspection:read">
        <InspectionRulesPage />
      </ProtectedRoute>
    ),
  },
  {
    // İzin backend'le BİREBİR: `stock-count.routes.ts` okuma uçları `warehouse:read`.
    // Detay da aynı izinle açılır; YAZMA yüzeyi sayfanın İÇİNDE ayrıca kapılı
    // (`warehouse:transfer` · Tamamla için `roll:manual-adjust` + `yarn:write`).
    path: "operations/stock-counts",
    element: (
      <ProtectedRoute requirePermission="warehouse:read">
        <StockCountsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/stock-counts/:id",
    element: (
      <ProtectedRoute requirePermission="warehouse:read">
        <StockCountDetailPage />
      </ProtectedRoute>
    ),
  },
  {
    // Depolar — "tek depo varken gizle" kuralının DIŞINDA (ikinci depoyu açmanın
    // tek yolu burasıdır); yalnız izinle kapılı. Karo ile route AYNI izni taşır.
    path: "definitions/warehouses",
    element: (
      <ProtectedRoute requirePermission="warehouse:read">
        <WarehousesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/fabric-properties",
    element: (
      <ProtectedRoute requirePermission="property:read">
        <FabricPropertiesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/subcontractor-categories",
    element: (
      <ProtectedRoute requirePermission="subcontractor:read">
        <SubcontractorCategoriesPage />
      </ProtectedRoute>
    ),
  },
  { path: "definitions/subcontractors", element: <LegacyCariRedirect screen="subcontractors" /> },
  {
    path: "definitions/station-capabilities",
    element: (
      <ProtectedRoute requirePermission="station:read">
        <StationCapabilitiesPage />
      </ProtectedRoute>
    ),
  },
  // B3: ayrı "Etiket Tasarımı" listesi Etiketler › Düzenler'in birebir aynısıydı → tek ekran.
  { path: "definitions/label-templates", element: <Navigate to="/definitions/labels?tab=templates" replace /> },
  { path: "definitions/label-templates/:id", element: <LegacyLabelStudioRedirect /> },
  {
    path: "definitions/labels/studio/:id",
    element: (
      <ProtectedRoute requirePermission="label-template:write">
        <LabelStudioPage />
      </ProtectedRoute>
    ),
  },
  {
    // Belge tasarım ekranları (4 adet) — `admin:settings` VEYA
    // `document-template:read|write`. Liste `lib/permissions.ts`te tek kaynak;
    // `tile-config.ts` kartları AYNI listeyle süzer (ayrışırsa kart görünür
    // ama tıklayınca /forbidden'a düşer).
    path: "definitions/document-templates",
    element: (
      <ProtectedRoute requireAnyPermission={DOCUMENT_DESIGN_READ}>
        <DocumentTemplatesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/traveler-card",
    element: (
      <ProtectedRoute requireAnyPermission={DOCUMENT_DESIGN_READ}>
        <TravelerCardSettingsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/traveler-card-studio",
    element: (
      <ProtectedRoute requireAnyPermission={DOCUMENT_DESIGN_READ}>
        <TravelerCardStudioPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/free-documents",
    element: (
      <ProtectedRoute requireAnyPermission={DOCUMENT_DESIGN_READ}>
        <FreeDocumentsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Belge Tasarımcısı — kart ile AYNI izin listesi; GrapesJS sayfanın içinde tembel yüklenir.
    path: "definitions/document-designer",
    element: (
      <ProtectedRoute requireAnyPermission={DOCUMENT_DESIGN_READ}>
        <DocumentDesignerPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "definitions/document-designer/:id",
    element: (
      <ProtectedRoute requireAnyPermission={DOCUMENT_DESIGN_READ}>
        <DocumentDesignerPage />
      </ProtectedRoute>
    ),
  },
  {
    // Saha tabletleri (allowlist + makine ataması) → Yetkilendirme→Cihaz Erişimi'ne
    // taşındı. "Cihaz Kaydı" (Donanım: metre/yazıcı/tartı) ile karışmasın diye
    // UI'da "Tabletler" adıyla görünür.
    path: "access/devices",
    element: (
      <ProtectedRoute requirePermission="admin:settings">
        <DevicesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "access/devices/:id",
    element: (
      <ProtectedRoute requirePermission="admin:settings">
        <DeviceDetailPage />
      </ProtectedRoute>
    ),
  },

  // Yetkilendirme (Admin)
  {
    path: "access",
    element: (
      <ProtectedRoute requirePermission="admin:users">
        <AccessHubPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "access/users",
    element: (
      <ProtectedRoute requirePermission="admin:users">
        <AccessUsersPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "access/users/:id",
    element: (
      <ProtectedRoute requirePermission="admin:users">
        <UserFootprintPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "access/templates",
    element: (
      <ProtectedRoute requirePermission="admin:users">
        <TemplatesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "access/permissions",
    element: (
      <ProtectedRoute requirePermission="admin:users">
        <PermissionsCatalogPage />
      </ProtectedRoute>
    ),
  },
  {
    // Patron bulutu: teknik kullanıcı (bulut yazmalarının aktörü) + bulut hesapları (salt okunur).
    path: "access/patron-bulut",
    element: (
      <ProtectedRoute requirePermission="admin:users">
        <PatronCloudPage />
      </ProtectedRoute>
    ),
  },
  {
    // Patron telefonu bağlantı karekodu (yalnız adres; sır yok) — Yönetim Bulutu ile aynı izin.
    path: "access/patron-telefon",
    element: (
      <ProtectedRoute requirePermission="admin:users">
        <PatronPhonePage />
      </ProtectedRoute>
    ),
  },

  // Sistem — hub + alt sayfalar
  {
    path: "system",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_HUB_ACCESS}>
        <SystemHubPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/activity",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_ACTIVITY_ACCESS}>
        <ActivityPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/print-history",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_PRINT_HISTORY_ACCESS}>
        <PrintHistoryPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/perf",
    element: (
      <ProtectedRoute requirePermission="admin:settings" requireSystemAccount>
        <PerfPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/server-status",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_SERVER_STATUS_ACCESS}>
        <ServerStatusPage />
      </ProtectedRoute>
    ),
  },
  {
    // Bağlı İstemciler — karo ile AYNI izin (`tile-config.ts` → key "clients").
    // Ayrışırsa kullanıcı kartı görür, tıklar, /forbidden'a düşer.
    path: "system/clients",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_CLIENTS_ACCESS}>
        <ClientsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/work-sessions",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_WORK_SESSIONS_ACCESS}>
        <WorkSessionsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Veri Aktarımı — `data:import` yetkisi (admin:settings DEĞİL): toplu
    // yükleme sistem yönetimi değil, veri yönetimi işidir ve ayrı atanır.
    path: "system/data-import",
    element: (
      <ProtectedRoute requirePermission="data:import">
        <DataImportPage />
      </ProtectedRoute>
    ),
  },
  {
    // Mükerrer Kayıtlar — `master-data:merge`. ⚠️ tile-config.ts'teki karo ile
    // AYNI kod; ayrışırsa kullanıcı karoyu görür, tıklar ve /forbidden'a düşer.
    path: "system/duplicates",
    element: (
      <ProtectedRoute requirePermission="master-data:merge">
        <DuplicatesPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/backups",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_BACKUPS_ACCESS}>
        <BackupsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/db-restore",
    element: (
      <ProtectedRoute requirePermission="admin:settings" requireSystemAccount>
        <DbRestorePage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/read-only-db",
    element: (
      <ProtectedRoute requirePermission="admin:settings" requireSystemAccount>
        <ReadOnlyDbPage />
      </ProtectedRoute>
    ),
  },
  {
    // Eski "Genel Ayarlar" adresi — üç ekrana bölündü (2026-09-24); yer imi /
    // palet geçmişi `?tab=` ile doğru ekrana yönlenir. Kapısız: hedefler kapılı.
    path: "system/settings",
    element: <LegacySettingsRedirect />,
  },
  {
    path: "system/printing",
    element: (
      <ProtectedRoute requireAnyPermission={SETTINGS_PRINTING_ACCESS}>
        <SettingsSurfacePage surface="printing" title={screenTitle("/system/printing")} />
      </ProtectedRoute>
    ),
  },
  {
    // Kapı DAR içerik DAR: yalnız yerel donanım (sunucuya yazmaz).
    path: "system/workstation",
    element: (
      <ProtectedRoute requireAnyPermission={SETTINGS_WORKSTATION_ACCESS}>
        <SettingsSurfacePage surface="workstation" title={screenTitle("/system/workstation")} />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/company",
    element: (
      <ProtectedRoute requireAnyPermission={SETTINGS_COMPANY_ACCESS}>
        <SettingsSurfacePage surface="company" title={screenTitle("/system/company")} />
      </ProtectedRoute>
    ),
  },
  {
    // Fabrikanın DAVRANIŞ bayrakları — modül anahtarlarından ayrı ekran
    // (2026-09-04). Kapı Genel Ayarlar'ınkinden DAR: `settings:workstation`
    // burada yeterli DEĞİL (bu satırlar sunucuya yazılır, tüm fabrikayı
    // etkiler); "Bu Bilgisayar" bölümünün gerekçesi buraya uzanmaz.
    // Numara biçimi — DAVRANIŞ bayraklarından ayrı ekran (Faz C): bayrak "nasıl
    // çalışıyor", numara biçimi "kayıtlar hangi kimlikle doğuyor" sorusudur ve
    // geri alınamaz nitelikte (basılmış belge değişmez). Kendi izni + ayar
    // şifresi; kapı ucun kendisinde de var.
    path: "system/numbering",
    element: (
      <ProtectedRoute requirePermission="settings:numbering">
        <NumberingPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/feature-flags",
    element: (
      <ProtectedRoute requireAnyPermission={SETTINGS_FLAGS_ACCESS}>
        <FeatureFlagsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Güncellemeler — sunucu + bu bilgisayar TEK sayfada (kullanıcı kararı 2026-10-12). KAPISIZ: her panel
    // kullanıcısı açar (karo `public`); onay düğmeleri sayfa içinde `license:manage`e, sunucu satırı izinsize `/ozet`ten.
    path: "system/updates",
    element: <UpdatesPage />,
  },
  // Eski iki adres (panel güncellemesi · sunucu güncellemeleri) — kayıtlı sekme/favori/bağlantı yeni sayfaya düşer.
  { path: "system/update", element: <Navigate to="/system/updates" replace /> },
  { path: "system/server-updates", element: <Navigate to="/system/updates" replace /> },
  {
    // Lisans — karo ile AYNI küme (`LICENSE_ACCESS`). Gözlem kipinde satıcıya
    // özeldir: karo/palet gizler, sayfa da aynı yüklemle kendi notunu basar.
    path: "system/license",
    element: (
      <ProtectedRoute requireAnyPermission={LICENSE_ACCESS}>
        <LicensePage />
      </ProtectedRoute>
    ),
  },
  {
    // Hata raporları (3.6) — müşteri onayı + şeffaflık listesi; karo ile AYNI kod (`system/error-reports`).
    path: "system/error-reports",
    element: (
      <ProtectedRoute requirePermission="admin:settings">
        <ErrorReportsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Hakkında — lisans sahibi · no · sürüm (görünür filigran); `system/about` manifestosu.
    path: "system/about",
    element: (
      <ProtectedRoute requirePermission="license:view">
        <AboutPage />
      </ProtectedRoute>
    ),
  },
  {
    // Modüller (Sistem Profili) — satıcı ekranı ve modül anahtarlarının TEK evi.
    // ⚠️ KİMLİK KAPISI SUPAPLI (`isSuperadminGateOpen`): süperadmin hesabı
    // doğmamış bir kurulumda fabrika yöneticisi buraya GİRER ve yazar — yoksa
    // modüller bir daha açılamazdı (Genel Ayarlar'daki ikinci yazma yolu
    // 2026-09-04'te kaldırıldı). Hesap doğduğu an sayfa fabrikaya kapanır.
    // ⚠️ Karo `permission`ı ile AYNI kod — `tile-route-permission.test`.
    path: "system/module-profile",
    element: (
      <ProtectedRoute requirePermission="admin:settings" requireSystemAccount>
        <ModuleProfilePage />
      </ProtectedRoute>
    ),
  },
  {
    // K19 Menü Düzeni — karo `permission`ı ile AYNI kod (`tile-route-permission.test`).
    path: "system/menu-layout",
    element: (
      <ProtectedRoute requirePermission="admin:settings">
        <MenuLayoutPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/logs",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_ACTIVITY_ACCESS}>
        <SystemEventsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/archive",
    element: (
      <ProtectedRoute requirePermission="admin:settings" requireSystemAccount>
        <ActivityArchivePage />
      </ProtectedRoute>
    ),
  },
  {
    // Top Arşivi — admin:settings ile kilitli (Sistem hub'ının tamamı gibi).
    // Envanter sekmesindeki eski hâli roll:read ile açıktı; taşıma yetkiyi de
    // daralttı, bu bilinçli.
    path: "system/roll-archive",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_ROLL_ARCHIVE_ACCESS}>
        <RollArchivePage />
      </ProtectedRoute>
    ),
  },
  {
    path: "system/archive/search",
    element: (
      <ProtectedRoute requireAnyPermission={SYSTEM_ACTIVITY_ACCESS}>
        <ArchiveSearchPage />
      </ProtectedRoute>
    ),
  },

  // Operasyon — hub + alt sayfalar
  { path: "operations", element: <OperationsHubPage /> },
  // T5 menü bölümleri: izinsiz kart sayfaları (operations ile aynı desen) — her karo kendi izniyle süzülür.
  { path: "sales", element: <OperationsHubPage section="planning" /> },
  { path: "production", element: <OperationsHubPage section="production" /> },
  { path: "warehouse", element: <OperationsHubPage section="warehouse" /> },
  { path: "shipping", element: <OperationsHubPage section="shipping" /> },
  {
    path: "operations/orders",
    element: (
      <ProtectedRoute requirePermission="order:read">
        <OrdersPage />
      </ProtectedRoute>
    ),
  },
  {
    // Operasyon Merkezi — karo (`tiles/planning.ts`) ile AYNI izin; zincir alanları uçta izinle düşer.
    path: "operations/operasyon-merkezi",
    element: (
      <ProtectedRoute requirePermission="order:read">
        <OperasyonMerkeziPage />
      </ProtectedRoute>
    ),
  },
  {
    // Sipariş kayıt sayfası — liste ile AYNI izin (yan panelin "Tam sayfa"sı, ⌘/Ctrl+tık).
    path: "operations/orders/:id",
    element: (
      <ProtectedRoute requirePermission="order:read">
        <OrderRecordPage />
      </ProtectedRoute>
    ),
  },
  {
    // Defter onarımı — `shipping:write` YETMEZ: geçmiş bir sevkiyatın sipariş
    // defterini değiştirir ve irsaliyenin yeni sürümünü doğurur.
    path: "operations/allocation-repair",
    element: (
      <ProtectedRoute requirePermission="shipping:repair-allocation">
        <AllocationRepairPage />
      </ProtectedRoute>
    ),
  },
  {
    // Tek iş emri (D4/D5): birleşik liste + tek oluştur sayfası + Ana iş emri detayı. Karo izinleriyle BİREBİR
    // (`is-emirleri` okuma üçlüsü, `is-emri-olustur` yazma üçlüsü); modül kapısı `ROUTE_MODULE` (`is-emirleri`).
    path: "is-emirleri",
    element: (
      <ProtectedRoute requireAnyPermission={["workorder:read", "weavingorder:read", "warpbeam:read"]}>
        <IsEmirleriPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "is-emirleri/yeni",
    element: (
      <ProtectedRoute requireAnyPermission={["workorder:write", "weavingorder:write", "warpbeam:write"]}>
        <IsEmriOlusturPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "is-emirleri/:id",
    element: (
      <ProtectedRoute requireAnyPermission={["workorder:read", "weavingorder:read", "warpbeam:read"]}>
        <AnaIsEmriDetayPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/work-orders",
    element: (
      <ProtectedRoute requirePermission="workorder:read">
        <WorkOrdersPage />
      </ProtectedRoute>
    ),
  },
  {
    // Karo ile AYNI izin (tile-config `work-order-events`).
    path: "operations/work-order-events",
    element: (
      <ProtectedRoute requirePermission="workorder:read">
        <WorkOrderEventsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/work-orders/new",
    element: (
      <ProtectedRoute requirePermission="workorder:write">
        <WorkOrderFormPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/work-orders/:id/edit",
    element: (
      <ProtectedRoute requirePermission="workorder:write">
        <WorkOrderFormPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/work-orders/:id",
    element: (
      <ProtectedRoute requirePermission="workorder:read">
        <WorkOrderDetailPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/rolls",
    element: (
      <ProtectedRoute requirePermission="roll:read">
        <RollsPage />
      </ProtectedRoute>
    ),
  },
  {
    // ESKİ "Kurşun Sırası" adresi — 2026-08-05'te ekran Kurşun Planlama ile
    // birleşti. Route SİLİNMEDİ yönlendirildi: kayıtlı sekme / eski komut paleti
    // girişi / kullanıcının ezberlediği adres boş sayfaya düşmesin.
    path: "operations/kursun-queue",
    element: <Navigate to="/operations/kursun-dagitim" replace />,
  },
  {
    path: "operations/kursun-dagitim",
    element: (
      // Kurşun Planlama = eski Kurşun Sırası + Kurşun Dağıtım. Kaliteci sırayı
      // yönetir, dağıtımcı makineye verir → iki izinden HERHANGİ biri yeterli
      // (karo ile birebir aynı kapı). Bayrak (kursunBypassEnabled) route'u
      // KAPATMAZ ve karoyu da etkilemez; yalnız ekranın içindeki dağıtım
      // kontrollerini açar/kapatır.
      <ProtectedRoute requireAnyPermission={["quality:write", "workorder:distribute"]}>
        <KursunDagitimPage />
      </ProtectedRoute>
    ),
  },
  {
    // H4: metre sapmaları — karo ile aynı izin (okuma + ofis onayı).
    path: "operations/kursun-sapmalar",
    element: (
      <ProtectedRoute requirePermission="kursun:meter-approve">
        <MeterDeviationsPage />
      </ProtectedRoute>
    ),
  },
  {
    // F10: fason kokpiti — karo ile aynı liste (backend `requireAnyPermission("subcontractor:read", "workorder:read")`).
    path: "operations/fason-kokpiti",
    element: (
      <ProtectedRoute requireAnyPermission={["subcontractor:read", "workorder:read"]}>
        <FasonCockpitPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/product-balance",
    element: (
      <ProtectedRoute requirePermission="workorder:read">
        <ProductBalancePage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/shipments",
    element: (
      <ProtectedRoute requirePermission="shipping:read">
        <ShipmentsPage />
      </ProtectedRoute>
    ),
  },
  {
    // Fasondan doğrudan sevk tam-sayfa detayı — statik "direct" segmenti dinamik
    // ":id"den önce sıralanır (RR6 ranking) → çuval sevkiyatı detayını gölgelemez.
    path: "operations/shipments/direct/:id",
    element: (
      <ProtectedRoute requirePermission="shipping:read">
        <DirectShipmentDetailPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/shipments/:id",
    element: (
      <ProtectedRoute requirePermission="shipping:read">
        <ShipmentDetailPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/sack-store",
    element: (
      <ProtectedRoute requirePermission="shipping:read">
        <SackStorePage />
      </ProtectedRoute>
    ),
  },
  {
    // "Çuval & Top Arama" ekranı "Çuval Deposu / Paketleme" hub'ına birleşti —
    // kayıtlı sekmeler/scan-anywhere hedefleri kırılmasın diye eski route yönlenir.
    path: "operations/sack-search",
    element: <Navigate to="/operations/sack-content-edit" replace />,
  },
  {
    // Okutarak Sevk, Sevk Kapısı'na (eski Çuval Depo) gömüldü — kayıtlı
    // sekmeler/scan-anywhere hedefleri kırılmasın diye eski route yönlenir.
    path: "operations/scan-dispatch",
    element: <Navigate to="/operations/sack-store" replace />,
  },
  {
    path: "operations/sack-content-edit",
    element: (
      <ProtectedRoute requirePermission="shipping:write">
        <SackContentEditPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/relabel-station",
    element: (
      <ProtectedRoute requireAnyPermission={["roll:write", "label:edit"]}>
        <RelabelStationPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/accounting-dispatch",
    element: (
      <ProtectedRoute requireAnyPermission={["shipping:read", "report:sales"]}>
        <AccountingDispatchPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/kartela",
    element: (
      <ProtectedRoute requirePermission="kartela:read">
        <KartelaPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/returns",
    element: (
      <ProtectedRoute requirePermission="return:read">
        <ReturnsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "operations/e-irsaliye",
    element: (
      <ProtectedRoute requirePermission="eirsaliye:read">
        <EIrsaliyeRecordsPage />
      </ProtectedRoute>
    ),
  },

  // Raporlar — domain bazlı hub'lar; alt sayfalar etap etap doldurulur
  { path: "reports", element: <ReportsHubPage /> },
  {
    path: "reports/production",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <Navigate to="/reports?kategori=uretim" replace />
      </ProtectedRoute>
    ),
  },
  // Makine Duruşları raporu (D4-A4) — rejim `ROUTE_REGIME` (yaprak: dokuma ∨ üretim ∧ makine duruşu takibi);
  // izin backend ucuyla aynı (`report:production`); v2 bayrağına bağlı DEĞİL (`V2_KEYS_WITH_OWN_PAGE`).
  {
    path: "reports/production/makine-duruslari",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <MachineStopsReportPage />
      </ProtectedRoute>
    ),
  },
  // Eski kategori hub'ları (2026-11-12, raporları panelden kalktı): ekran anahtarı (`screen-catalog`, bildirim
  // `panelEkran`) yaşadığı için adres Rapor Merkezi'ne yönlenir; izin aynı kalır.
  {
    path: "reports/quality",
    element: (
      <ProtectedRoute requirePermission="report:quality">
        <Navigate to="/reports?kategori=kalite" replace />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/inventory",
    element: (
      <ProtectedRoute requirePermission="report:inventory">
        <Navigate to="/reports?kategori=uretim" replace />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/subcontract",
    element: (
      <ProtectedRoute requirePermission="report:subcontract">
        <Navigate to="/reports?kategori=uretim" replace />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/production/batch-trace",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <BatchTracePage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/production/traveler-trace",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <TravelerTracePage />
      </ProtectedRoute>
    ),
  },
  // Satış kategori hub'ı (2026-11-12, son eski raporu panelden kalktı): ekran anahtarı yaşadığı için Rapor Merkezi'ne yönlenir.
  {
    path: "reports/sales",
    element: (
      <ProtectedRoute requirePermission="report:sales">
        <Navigate to="/reports?kategori=satis-sevkiyat" replace />
      </ProtectedRoute>
    ),
  },
  // ── Paket C4 — ön muhasebe raporları (2026-08-14) ─────────────────────────
  // ⚠️ ADRES KALIBI PAZARLIK DIŞI: `/reports/<kategori>/<rapor>` (ÜÇ segment).
  // Modül kapısı (`ROUTE_MODULE`) kategoriyi path'in İKİNCİ segmentinden çözer;
  // iki segmentli adreste (`/reports/finance-aging` gibi) kapı ve komut paleti
  // girişi ayrışır. Adres değişecekse tek dokunulacak yer
  // `Reports/Finance/tile-config.ts`'teki `to` alanlarıdır.
  // ── Dokuma raporları (Dilim 5, 2026-09-14) — rejim kapısı `ROUTE_MODULE` aynasından
  //    (`reports/dokuma` → dokumaEnabled); üç segmentli adres (modül kapısı şartı); izin
  //    `report:production` (1e hükmü ③); karne eylemleri ekran içinde PermissionGate.
  // Masraf Özeti (D4-H1) — rejim `ROUTE_MODULE` (`reports/finance` → financeEnabled); izin backend ucuyla aynı
  // (`report:finance`). v2 zarfını çizer ama rapor v2 bayrağına bağlı DEĞİL (`V2_KEYS_WITH_OWN_PAGE`).
  {
    path: "reports/finance/masraf-ozeti",
    element: (
      <ProtectedRoute requirePermission="report:finance">
        <ExpenseSummaryPage />
      </ProtectedRoute>
    ),
  },
  // Kârlılık (D4-G3) — rejim `ROUTE_MODULE` (`reports/maliyet` → maliyetEnabled); izin katalogla aynı (`cost:read`);
  // uç ayrıca ön muhasebe + `report:finance` ister, sayfa ikisi yoksa sorgu atmaz. v2 bayrağına bağlı DEĞİL.
  {
    path: "reports/maliyet/karlilik",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <ProfitabilityReportPage />
      </ProtectedRoute>
    ),
  },
  // Maliyet raporları (MAL-7) — rejim `ROUTE_MODULE` (`reports/maliyet` → maliyetEnabled); hub iplik ihtiyacı
  // (`report:yarn-need`) ya da dokuma verimliliği (`cost:read`, SY-D3) okuyana açık, karolar kendi izniyle süzülür.
  {
    path: "reports/maliyet",
    element: (
      <ProtectedRoute requireAnyPermission={["report:yarn-need", "cost:read"]}>
        <MaliyetReportsHubPage />
      </ProtectedRoute>
    ),
  },
  // Dokuma maliyet verimliliği (SY-D3) — izin backend ucuyla aynı (`cost:read`); v2 bayrağına bağlı DEĞİL.
  {
    path: "reports/maliyet/dokuma-verimlilik",
    element: (
      <ProtectedRoute requirePermission="cost:read">
        <WeavingEfficiencyPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/dokuma",
    element: (
      // Dokuma raporları (`report:production`) ya da Denye Sapması (`warpspec:read`, devere F2) okuyana açık; karolar kendi izniyle süzülür.
      <ProtectedRoute requireAnyPermission={["report:production", "warpspec:read"]}>
        <Navigate to="/reports?kategori=dokuma" replace />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/dokuma/karne",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <KarnePage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/dokuma/levent-bitis-tahmini",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <LeventBitisTahminiPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/dokuma/denye-sapma",
    element: (
      <ProtectedRoute requirePermission="warpspec:read">
        <DenyeSapmaPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/dokuma/devereci-karnesi",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <DevereciKarnesiPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/dokuma/makine-karnesi",
    element: (
      <ProtectedRoute requirePermission="report:production">
        <MakineKarnesiPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/finance",
    element: (
      <ProtectedRoute requirePermission="report:finance">
        <Navigate to="/reports?kategori=para" replace />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/finance/cash-book",
    element: (
      <ProtectedRoute requirePermission="report:finance">
        <CashBookPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/finance/vat-summary",
    element: (
      <ProtectedRoute requirePermission="report:finance">
        <VatSummaryPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/finance/fx-diff",
    element: (
      <ProtectedRoute requirePermission="report:finance">
        <FxDiffPage />
      </ProtectedRoute>
    ),
  },
  // Müşteri kategori hub'ı (2026-11-12, son eski raporu panelden kalktı): ekran anahtarı yaşadığı için Rapor Merkezi'ne yönlenir.
  {
    path: "reports/customer",
    element: (
      <ProtectedRoute requirePermission="report:customer">
        <Navigate to="/reports" replace />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/audit",
    element: (
      <ProtectedRoute requirePermission="report:audit">
        <AuditReportsHubPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/audit/system-log-summary",
    element: (
      <ProtectedRoute requirePermission="report:audit">
        <SystemLogSummaryPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "reports/audit/user-activity",
    element: (
      <ProtectedRoute requirePermission="report:audit">
        <UserActivityPage />
      </ProtectedRoute>
    ),
  },
  // Raporlar v2 — 14 temel rapor yaprağı katalogdan (izin `izin`, kapı bayrak + `hazir`; `_v2/routes.tsx`).
  ...reportV2Routes.filter((r) => !V2_KEYS_WITH_OWN_PAGE.has(String(r.path).replace(/^reports\//, ""))),
  ...customReportRoutes,
  // bildirim: yönetici profilleri + fabrika varsayılanı — karo (`System/tile-config.ts`) ile AYNI erişim listesi.
  {
    path: "system/notification-profiles",
    element: (
      <ProtectedRoute requireAnyPermission={NOTIFICATION_PROFILES_ACCESS}>
        <NotificationProfilesPage />
      </ProtectedRoute>
    ),
  },

  { path: "*", element: <Navigate to="/" replace /> },
];
