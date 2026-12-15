import SalesTableEmptyState from './SalesTableEmptyState';
import {documentDate,documentDateTime} from '../utils/documentDateTime';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';

import {Edit2,Eye,Printer,RefreshCw,X,Layers,FileText,Check,ClipboardCheck,Trash2,Plus} from 'lucide-react';

import SearchBar from './SearchBar';
import {RemovalDialog} from '../hooks/usePurchaseItemRemoval';
import SupplierSearch from './SupplierSearch';
import {salesApi,deliveryRouteApi,salesReturnApi} from '../api/apiClient';

import FilterSelect from './FilterSelect';

import DateRangePicker,{matchesDateRange} from './DateRangePicker';

import StatusBadge from './StatusBadge';

import {hasPermission, canPerformAction} from '../utils/moduleAccess';
import { usePermissionGuard } from '../context/PermissionGuardContext';

import {printA4Report} from '../utils/printReport';
import {printHeldBill} from '../utils/heldBillPrint';
import {packingFields,packingTotals,packingValue} from '../utils/invoicePacking';

import '../views/GrnView.css';
import '../views/OnholdBillEditor.css';
import './OnholdBillsTable.css';



export default function OnholdBillsTable({bills=[],loading,user,scope,onScopeChange,query,onQueryChange,status,onStatusChange,onRefresh,onView,onPrint,onEdit,onCancel,

  selected=[],onSelect,onMerge,merging=false,archive=false,history=false,posOnly=false,workspace,onWorkspaceChange,initialSelection=false,initialCustomer='',reviewQueue,onReviewQueueChange}) {

  const [from,setFrom]=useState(''),[to,setTo]=useState('');
  const [selecting,setSelecting]=useState(initialSelection),[customer,setCustomer]=useState(initialCustomer || '');

  useEffect(()=>{if(initialSelection){setSelecting(true);}},[initialSelection]);
  const [route,setRoute]=useState(''),[routes,setRoutes]=useState([]);
  const [selectionQuery,setSelectionQuery]=useState('');
  const [returnPicker,setReturnPicker]=useState(null),[returnIds,setReturnIds]=useState([]),[returnBusy,setReturnBusy]=useState(false),[returnError,setReturnError]=useState('');
  const [returnOptions,setReturnOptions]=useState([]);
  const [pendingRemoval,setPendingRemoval]=useState(null);
  const { guardAction } = usePermissionGuard();
  const [localReviewQueue,setLocalReviewQueue]=useState(false);
  const setReviewQueue=onReviewQueueChange || setLocalReviewQueue;
  const canReviewPermission=canPerformAction(user,'onhold','edit') || hasPermission(user,'SALES_EDIT');
  const canSelectPermission=canPerformAction(user,'sales','create') || canPerformAction(user,'sales','edit') || hasPermission(user,'SALES_EDIT');
  const canReview=!archive && !history && !posOnly && canReviewPermission && Boolean(onEdit);
  const showReviewQueue=canReview && (reviewQueue ?? localReviewQueue);
  const automaticCustomer=useRef(false);
  useEffect(()=>{if(selected.length===0 && automaticCustomer.current){automaticCustomer.current=false;setCustomer('');}},[selected.length]);
  const [invoiceDiscount,setInvoiceDiscount]=useState(''),[cashDiscount,setCashDiscount]=useState('');
  useEffect(()=>{let active=true;if(archive || !selecting)return;deliveryRouteApi.getActive().then(response=>{const data=response.data?.data || response.data;if(active)setRoutes(Array.isArray(data)?data:[]);}).catch(()=>{});return()=>{active=false;};},[archive,selecting]);
  const routeOptions=[...new Map([...bills.filter(b=>b.customerDeliveryRouteId!=null).map(b=>({id:String(b.customerDeliveryRouteId),name:b.customerDeliveryRouteName || b.customerDeliveryRouteCode,code:b.customerDeliveryRouteCode})),...routes.map(row=>({id:String(row.id),name:row.routeName || row.routeCode,code:row.routeCode,customerIds:row.customerIds}))].map(row=>[row.id,row])).values()].sort((a,b)=>(a.name || '').localeCompare(b.name || ''));
  const canSelect=!archive && !history && !posOnly && canSelectPermission && Boolean(onSelect && onMerge);
  const showSelection=canSelect && selecting;
  useEffect(()=>{onWorkspaceChange?.(showSelection || showReviewQueue);return()=>onWorkspaceChange?.(false);},[showSelection,showReviewQueue,onWorkspaceChange]);
  const directoryScope=scope==='others'?'others':'mine';
  const effectiveOwnerScope=showSelection || showReviewQueue?scope:directoryScope;
  useEffect(()=>{if(!showSelection && !showReviewQueue && scope!=='mine' && scope!=='others')onScopeChange?.('mine');},[showSelection,showReviewQueue,scope,onScopeChange]);
  const showStaff=effectiveOwnerScope!=='mine';
  const directoryColumnCount=(showStaff?8:7)-(showReviewQueue?1:0);
  const effectiveStatus=showReviewQueue?'SENT_TO_WAREHOUSE':showSelection?'STOCK_ADJUSTED':status;
  const reviewedBills=bills.filter(b=>!b.originalCopy && b.status==='STOCK_ADJUSTED');
  // Route membership is current customer data; older bill responses may omit route fields.
  const routeCustomerIds=routeOptions.find(row=>row.id===route)?.customerIds;
  const routeCustomers=Array.isArray(routeCustomerIds)?new Set(routeCustomerIds.map(String)):null;
  const routeBills=reviewedBills.filter(b=>!route || (routeCustomers?routeCustomers.has(String(b.customerId)):String(b.customerDeliveryRouteId)===route));
  const customers=[...new Map((showSelection?routeBills:bills.filter(b=>!b.originalCopy)).filter(b=>b.customerId!=null).map(b=>[String(b.customerId),{id:String(b.customerId),name:b.customerName || b.customerCode || `Customer ${b.customerId}`,address:b.customerAddress || '',code:b.customerCode || ''}])).values()].sort((a,b)=>a.name.localeCompare(b.name) || a.address.localeCompare(b.address));

  const copyStatus=b=>['CANCELLED','INVOICE_CANCELLED','VOIDED'].includes(b.status)?'CANCELLED':'BILLED';

  const displayStatus=b=>archive?copyStatus(b):b.status==='MERGED'?'INVOICE_CREATED':b.status==='YET_TO_PRINT'?'SENT_TO_WAREHOUSE':b.status;

  const visible=(showSelection?routeBills:bills).filter(b=>Boolean(b.originalCopy)===archive && b.status!=='HELD' && (!showReviewQueue || b.status==='SENT_TO_WAREHOUSE') && (effectiveStatus==='ALL' || displayStatus(b)===effectiveStatus) && (!customer || String(b.customerId)===customer) && matchesDateRange(b.createdAt || b.invoiceDate,from,to)).sort((a,b)=>{
    const dateOrder=String(b.createdAt || b.invoiceDate || '').localeCompare(String(a.createdAt || a.invoiceDate || '')) || String(b.id).localeCompare(String(a.id),undefined,{numeric:true});
    return dateOrder;
  });

  const printDirectory=(rows=visible)=>{

    const escape=value=>String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

    const statusLabel=value=>value==='BILLED'?'Billed':value==='STOCK_ADJUSTED'?'Warehouse Reviewed':value.replaceAll('_',' ');

    printA4Report({title:showReviewQueue?'Warehouse Review':archive?'Held Bills':'Onhold Bills',

      metaItems:[{label:'Search',value:escape(query) || 'All Bills'},{label:'Owner',value:effectiveOwnerScope==='mine'?'My Bills':effectiveOwnerScope==='others'?'Other Bills':'All Onhold Bills'},

        {label:'Route',value:escape(routeOptions.find(row=>row.id===route)?.name || 'All Routes')},{label:'Customer',value:escape(customers.find(row=>row.id===customer)?.name || 'All Customers')},{label:'Status',value:effectiveStatus==='ALL'?'All':escape(statusLabel(effectiveStatus))},{label:'Date range',value:escape(from || 'Any date')+' to '+escape(to || 'Any date')}],

      columns:[{header:'Onhold bill number',accessor:'number'},{header:'Customer',accessor:'customer'},
        ...(showStaff?[{header:'Staff',accessor:'staff'}]:[]),{header:'Values (LKR)',accessor:'total',align:'right'},{header:'Products',accessor:'products',align:'right'},{header:'Date',accessor:'date'},{header:'Status',accessor:'status'}],

      data:rows.map(b=>({number:escape(b.heldNumber),customer:escape(b.customerName),date:escape(documentDateTime(b.createdAt || b.invoiceDate)),staff:escape([b.createdByName || b.createdBy,b.createdByEmployeeCode].filter(Boolean).join(' · ')),

        products:b.items?.length || 0,total:Number(b.netTotal || 0).toFixed(2),status:escape(statusLabel(displayStatus(b)))})),

      summaryItems:[{label:'Total bills',value:String(rows.length)},{label:'Total (LKR)',value:rows.reduce((sum,b)=>sum+Number(b.netTotal || 0),0).toFixed(2)}],

    });

  };

  const editable=b=>!archive && !history && (b.canResume!==false || hasPermission(user,'SALES_EDIT'));

  const toggleSelection=()=>{const next=!showSelection;setReviewQueue(false);setSelecting(next);setInvoiceDiscount('');setCashDiscount('');setSelectionQuery('');setRoute('');automaticCustomer.current=false;setCustomer('');onSelect([]);onStatusChange(next?'STOCK_ADJUSTED':'ALL');if(!next)onScopeChange('mine');if(next){onQueryChange('');onScopeChange('all');}};
  const toggleReviewQueue=()=>{const next=!showReviewQueue;setReviewQueue(next);setSelecting(false);setRoute('');automaticCustomer.current=false;setCustomer('');setSelectionQuery('');setFrom('');setTo('');onSelect?.([]);onQueryChange('');onScopeChange(next?'all':'mine');onStatusChange(next?'SENT_TO_WAREHOUSE':'ALL');};
  const changeStatus=value=>{onSelect?.([]);onStatusChange(value);};

  const selectedBills=bills.filter(b=>selected.includes(b.id));
  const selectedPacking=packingTotals(Object.fromEntries(selectedBills.map(b=>[String(b.id),b.packing || {}])));

  const billsTotal=selectedBills.reduce((sum,b)=>sum+Number(b.netTotal || 0),0);
  const discountBase=Math.round(selectedBills.reduce((sum,b)=>sum+(b.subtotal!=null?Number(b.subtotal)-Number(b.discountAmount || 0):Number(b.netTotal || 0)/(1+Number(b.taxRate || 0)/100)),0)*100)/100;
  const validPercent=(value,max)=>/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})?$/.test(value) && Number.isFinite(Number(value || 0)) && Number(value || 0)>=0 && Number(value || 0)<=max;
  const discountRate=Number(invoiceDiscount || 0),cashRate=Number(cashDiscount || 0);
  const discountValid=validPercent(invoiceDiscount,20),cashValid=validPercent(cashDiscount,5);
  const discountValue=discountValid?Math.round(discountBase*discountRate)/100:0;
  const taxable=Math.max(0,discountBase-discountValue);
  const cashAmount=cashValid?Math.round(taxable*cashRate)/100:0;
  const invoiceTotal=discountValue || cashAmount?Math.round((taxable-cashAmount)*(1+Number(selectedBills[0]?.taxRate || 0)/100)*100)/100:billsTotal;
  const returnCustomer=selectedBills[0]?.customerId;
  const returnOwner=useRef(returnCustomer);returnOwner.current=returnCustomer;
  useEffect(()=>{setReturnIds([]);setReturnOptions([]);setReturnPicker(null);setReturnError('');},[returnCustomer]);
  const selectedReturnCredits=returnOptions.filter(credit=>credit.id!=null && !credit.unavailableReason && returnIds.includes(String(credit.id)));
  const returnAmount=Math.round(selectedReturnCredits.reduce((sum,credit)=>sum+Number(credit.available || 0),0)*100)/100;
  const appliedReturns=selectedReturnCredits.map(credit=>({...credit,amount:Math.round(Number(credit.available || 0)*100)/100}));
  const returnBalance=Math.max(0,Math.round((invoiceTotal-returnAmount)*100)/100);
  const pendingReturnCredit=Math.max(0,Math.round((returnAmount-invoiceTotal)*100)/100);
  const returnProductCount=appliedReturns.reduce((sum,r)=>sum+(Number(r.productCount!=null?r.productCount:(r.items?.length || 1))),0);
  const openReturns=async()=>{
    if(returnBusy || merging)return;
    setReturnBusy(true);setReturnError('');
    try{
      const response=await salesApi.previewHeldMerge(selected);
      const data=response.data?.data || response.data;
      if(returnOwner.current!==returnCustomer)return;
      const options=(data.salesReturns || data.returnCredits || []).map(r=>({...r}));
      try {
        if(selectedCustomer){
          const srRes=await salesReturnApi.search({customerId:selectedCustomer,size:50});
          const srList=srRes.data?.data?.content || srRes.data?.content || srRes.data?.data || [];
          if(Array.isArray(srList) && srList.length>0){
            const srMap=new Map();
            srList.forEach(sr=>{
              if(sr.id!=null)srMap.set(String(sr.id),sr);
              if(sr.returnNumber)srMap.set(String(sr.returnNumber),sr);
            });
            options.forEach(opt=>{
              const matched=srMap.get(String(opt.returnId)) || srMap.get(String(opt.id)) || srMap.get(String(opt.returnNumber));
              if(matched){
                opt.returnDate=opt.returnDate || matched.returnDate || matched.createdAt;
                opt.condition=opt.condition || matched.condition;
                opt.discount=opt.discount ?? matched.discountAmount ?? 0;
                opt.status=opt.status || matched.status;
                if(!opt.productSummary && Array.isArray(matched.items)){
                  opt.productSummary=matched.items.map(it=>it.productName || it.name).filter(Boolean).join(', ');
                }
              }
            });
          }
        }
      } catch(e){}
      const isCreditAvailable = opt => {
        if (Number(opt.available || 0) <= 0) return false;
        if (opt.unavailableReason) return false;
        const status = String(opt.status || '').toUpperCase();
        const settlement = String(opt.settlementStatus || '').toUpperCase();
        const nonCreditStatuses = [
          'DEDUCTED_IN_INVOICE', 'DEDUCTED_FROM_INVOICE', 'APPLIED_TO_INVOICE',
          'PARTIALLY_DEDUCTED', 'RETURNED_TO_CUSTOMER', 'ADDED_TO_DELIVERY',
          'NOT_ADDED_TO_DELIVERY', 'CANCELLED', 'CANCELED', 'DRAFT'
        ];
        if (nonCreditStatuses.includes(status) || nonCreditStatuses.includes(settlement)) {
          return false;
        }
        return true;
      };
      const filteredOptions = options.filter(opt => isCreditAvailable(opt) || returnIds.includes(String(opt.id)));
      setReturnOptions(filteredOptions);setReturnPicker(returnCustomer);
    }
    catch(error){setReturnError(error.response?.data?.message || error.message || 'Could not load sales returns.');}
    finally{setReturnBusy(false);}
  };
  const sameCustomer=new Set(selectedBills.map(b=>b.customerId)).size<=1;
  const selectedCustomer=selectedBills[0]?.customerId;
  const canMerge=selected.length>0 && selected.length<=100 && selectedBills.length===selected.length && sameCustomer && selectedBills.every(b=>b.status==='STOCK_ADJUSTED' && editable(b));
  const selectBill=(bill,checked)=>{if(checked){if(selected.length>=100 || (selectedCustomer!=null && selectedCustomer!==bill.customerId))return;if(!customer){automaticCustomer.current=true;setCustomer(String(bill.customerId));}onSelect([...selected,bill.id]);}else onSelect(selected.filter(id=>id!==bill.id));};
  const canSelectBill=b=>!loading && !merging && editable(b) && b.status==='STOCK_ADJUSTED' && b.customerId!=null && (selectedCustomer==null || selectedCustomer===b.customerId) && (selected.length<100 || selected.includes(b.id));

  useEffect(()=>{
    if(initialCustomer){
      const match=customers.find(c=>String(c.id)===String(initialCustomer) || c.name===String(initialCustomer));
      if(match){setCustomer(String(match.id));}else{setCustomer(String(initialCustomer));}
    }
  },[initialCustomer,customers]);

  const initialAutoSelectRef=useRef(false);
  useEffect(()=>{
    if(initialCustomer && !initialAutoSelectRef.current && visible.length>0){
      const matchingBills=visible.filter(b=>b.status==='STOCK_ADJUSTED' && canSelectBill(b));
      if(matchingBills.length>0 && selected.length===0){
        initialAutoSelectRef.current=true;
        onSelect?.(matchingBills.map(b=>b.id));
      }
    }
  },[initialCustomer,visible,selected.length,onSelect]);
  const activateBill=b=>{if(showSelection){if(canSelectBill(b))selectBill(b,!selected.includes(b.id));}else if(showReviewQueue){if(editable(b))onEdit(b);}else onView(b);};

  const directory=<div className="onhold-directory purchasing-no-shadows">


    <div className="onhold-directory-toolbar">

      <SearchBar value={query} onChange={e=>{onSelect?.([]);onQueryChange(e.target.value);}} onClear={()=>{onSelect?.([]);onQueryChange('');}} placeholder="Search onhold bills..." ariaLabel="Search onhold bills"/>

      <div className="onhold-directory-actions">
        {!archive && !history && !posOnly && !showSelection && !showReviewQueue && Boolean(onSelect && onMerge) && (
          <button
            type="button"
            className={`erp-button erp-button-primary${!canSelectPermission ? ' erp-action-restricted' : ''}`}
            aria-disabled={!canSelectPermission || undefined}
            title="New Invoice From Reviewed Bills"
            onClick={() => guardAction(canSelectPermission, { action: 'create an invoice from reviewed bills', moduleName: 'Sales Invoices', permission: 'SALES_CREATE' }, toggleSelection)}
            disabled={merging}
          >
            <Plus size={15}/>New Invoice
          </button>
        )}
        {!archive && !history && !posOnly && !showSelection && !showReviewQueue && Boolean(onEdit) && (
          <button
            type="button"
            className={`erp-button onhold-warehouse-review-button${!canReviewPermission ? ' erp-action-restricted' : ''}`}
            aria-disabled={!canReviewPermission || undefined}
            title="Review Bills Sent To Warehouse"
            onClick={() => guardAction(canReviewPermission, { action: 'review bills in Warehouse Review', moduleName: 'Onhold Bills', permission: 'ONHOLD_EDIT' }, toggleReviewQueue)}
            disabled={merging}
          >
            <ClipboardCheck size={15}/>Warehouse Review
          </button>
        )}
      </div>

      <div className="purchase-date-controls onhold-directory-controls">



        <DateRangePicker placeholder="Date Range" documentType="Onhold bills" from={from} to={to} onChange={(start,end)=>{onSelect?.([]);setFrom(start);setTo(end);}}/>





        {!showSelection && !showReviewQueue && <FilterSelect value={directoryScope} onChange={e=>onScopeChange(e.target.value)} aria-label="Onhold bill owner"><option value="mine">My Bills</option><option value="others">Other Bills</option></FilterSelect>}

        {!showSelection && !showReviewQueue && <FilterSelect value={status} onChange={e=>changeStatus(e.target.value)} aria-label="Onhold bill status">

          <option value="ALL">All Statuses</option>

          {archive?<option value="BILLED">Billed</option>:<>

          <option value="SENT_TO_WAREHOUSE">Sent To Warehouse</option>

          <option value="STOCK_ADJUSTED">Warehouse Reviewed</option>

          <option value="INVOICE_CREATED">Invoice Created</option>

          <option value="INVOICE_CANCELLED">Invoice Cancelled</option>

          </>}

          <option value="CANCELLED">{archive?'Cancelled':'Onhold Bill Cancelled'}</option>

        </FilterSelect>}

        {(query || route || customer || (!showSelection && !showReviewQueue && status!=='ALL') || from || to || (!showReviewQueue && !showSelection && directoryScope!=='mine')) && <button type="button" className="erp-button onhold-reset" title="Reset all filters to default" onClick={()=>{onQueryChange('');setRoute('');automaticCustomer.current=false;setCustomer('');changeStatus(showReviewQueue?'SENT_TO_WAREHOUSE':showSelection?'STOCK_ADJUSTED':'ALL');onScopeChange(showSelection || showReviewQueue?'all':'mine');setFrom('');setTo('');}}><X size={13}/>Reset</button>}



        <button type="button" className="onhold-toolbar-icon" aria-label="Print bill directory (A4)" title="Print bill directory (A4)" onClick={()=>printDirectory()} disabled={loading}><Printer size={15}/></button>

        <button type="button" className="onhold-toolbar-icon" aria-label="Refresh onhold bills" title="Refresh records" onClick={onRefresh} disabled={loading}><RefreshCw size={15} className={loading?'animate-spin':undefined}/></button>

      </div>

    </div>



    <div className="erp-table-frame erp-table-scroll onhold-directory-table" role="region" aria-label="Onhold bill records" aria-busy={Boolean(loading)}><table className={`erp-table${!loading && !visible.length?' sales-table-is-empty':''}`}><thead><tr>



      {['Onhold bill number','Customer',...(showStaff?['Staff']:[]),'Values','Products','Date','Status',...(showReviewQueue?[]:['Actions'])].map(label=><th key={label} className={`erp-table-heading ${label==='Actions'?'erp-table-actions':label==='Status'?'onhold-status':['Products','Values'].includes(label)?'onhold-money':''}`}>{label}</th>)}

    </tr></thead><tbody>

      {!loading && visible.map(b=><tr key={b.id} tabIndex={showSelection && !canSelectBill(b)?-1:0} aria-label={showSelection?`Select ${b.heldNumber}`:showReviewQueue?`Review onhold bill ${b.heldNumber}`:`View onhold bill ${b.heldNumber}`} aria-selected={showSelection?selected.includes(b.id):undefined} aria-disabled={showSelection?!canSelectBill(b):undefined} onClick={()=>activateBill(b)} onKeyDown={e=>{if(e.target===e.currentTarget && ['Enter',' '].includes(e.key)){e.preventDefault();activateBill(b);}}}>



        <td className="erp-table-cell erp-table-code">{showSelection && selected.includes(b.id) && <span className="onhold-selected-mark" aria-hidden="true"><Check size={13}/></span>}{b.heldNumber}</td><td className="erp-table-cell onhold-customer-name"><span>{b.customerName}</span>{b.customerAddress && <small className="onhold-customer-address">{b.customerAddress}</small>}</td>
        {showStaff && <td className="erp-table-cell onhold-staff"><span>{b.createdByName || b.createdBy}</span>{b.createdByEmployeeCode && <small>{b.createdByEmployeeCode}</small>}</td>}
        <td className="erp-table-cell onhold-money onhold-bill-total">LKR {Number(b.netTotal || 0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
        <td className="erp-table-cell onhold-money">{b.items?.length || 0}</td>
        <td className="erp-table-cell erp-table-date">{documentDate(b.createdAt || b.invoiceDate)}</td>

        <td className="erp-table-cell onhold-status"><StatusBadge status={displayStatus(b)} label={!archive && displayStatus(b)==='CANCELLED'?'ONHOLD BILL CANCELLED':undefined}/></td>

        {!showReviewQueue && <td className="erp-table-cell erp-table-actions" onClick={e=>e.stopPropagation()}><div className="erp-row-actions">
          {editable(b) && !posOnly && ['SENT_TO_WAREHOUSE','YET_TO_PRINT','STOCK_ADJUSTED'].includes(b.status) && hasPermission(user,'SALES_EDIT') && <button type="button" className="erp-table-icon-action" aria-label={`Adjust ${b.heldNumber}`} title={b.status==='STOCK_ADJUSTED'?'Edit Warehouse Review':'Warehouse Review'} onClick={()=>onEdit(b)}><Edit2 size={13}/></button>}

          <button type="button" className="erp-table-icon-action" aria-label={`Print ${b.heldNumber}`} title={archive?'Print held bill':'Print warehouse sheets'} disabled={!archive && b.canResume===false && !['CANCELLED','CANCELED','VOIDED','INVOICE_CANCELLED'].includes(b.status)} onClick={()=>archive?printHeldBill(b):onPrint(b)}><Printer size={13}/></button>
        </div></td>}

      </tr>)}

      {loading && <tr><td className="erp-table-cell onhold-loading-cell" colSpan={directoryColumnCount}><span role="status">Refreshing onhold bill records…</span></td></tr>}
      {!loading && !visible.length && <SalesTableEmptyState colSpan={directoryColumnCount} title={showReviewQueue?'No Bills Awaiting Review':'No Onhold Bills Found'} description={showReviewQueue?'Bills sent to warehouse will appear here. Try adjusting the search or date range.':'Try different filters, or use Open POS to create a new onhold bill.'}/>}

    </tbody></table></div>


  </div>;

  if(showReviewQueue)return <div className="grn-page onhold-editor onhold-warehouse-queue" aria-labelledby="warehouse-queue-title">
    <header className="onhold-review-header"><div className="onhold-review-heading"><span className="onhold-review-symbol"><Check size={20}/></span><div><h1 className="erp-dialog-title" id="warehouse-queue-title">Warehouse Review</h1><p>All bills sent to warehouse. Click a row to review products and packing.</p></div></div><button type="button" className="onhold-review-close" aria-label="Close warehouse review list" onClick={toggleReviewQueue}><X size={18}/></button></header>
    <div className="grn-form-body onhold-review-body">{directory}</div>
  </div>;
  if(!showSelection)return directory;
  const availableBills=visible.filter(b=>`${b.heldNumber} ${b.customerName} ${b.customerAddress || ''} ${b.createdByName || b.createdBy || ''}`.toLowerCase().includes(selectionQuery.trim().toLowerCase()));
  const availableTotal=Math.round(availableBills.reduce((sum,b)=>sum+Number(b.netTotal || 0),0)*100)/100;
  const resetInvoiceFilters=()=>{setRoute('');automaticCustomer.current=false;setCustomer('');setSelectionQuery('');setFrom('');setTo('');onSelect([]);};
  return <div className="grn-page onhold-editor onhold-invoice-workspace" aria-labelledby="onhold-invoice-title">
    <header className="onhold-review-header"><div className="onhold-review-heading"><span className="onhold-review-symbol"><FileText size={20}/></span><div><div className="onhold-review-title-row"><h1 className="erp-dialog-title" id="onhold-invoice-title">Create Invoice</h1></div><p>Select warehouse-reviewed bills for one customer. Click a row to select or deselect it.</p></div></div><button type="button" className="onhold-review-close" aria-label="Close create invoice" disabled={merging} onClick={toggleSelection}><X size={18}/></button></header>
    <div className="grn-form-body onhold-review-body"><div className="grn-workspace onhold-invoice-grid">
      <aside className="grn-entry onhold-invoice-details onhold-invoice-inputs" aria-label="Invoice Inputs">
        <h2 className="onhold-invoice-panel-title">Invoice Details</h2>
        <div className="onhold-invoice-selectors">
          <SupplierSearch selectOnFocus suppliers={routeOptions.map(row=>({id:row.id,name:row.name,code:row.code===row.name?'':row.code}))} codeAppearance="secondary" entityLabel="Route" label="Route" ariaLabel="Onhold bill route" placeholder="Search routes..." value={route} disabled={merging} onChange={value=>{setRoute(String(value));automaticCustomer.current=false;setCustomer('');onSelect([]);}}/>
          <SupplierSearch selectOnFocus key={`customer-${route}`} suppliers={customers.map(row=>({id:row.id,name:row.name,address:row.address}))} showAddress addressPosition="right" entityLabel="Customer" label="Customer" ariaLabel="Onhold bill customer" placeholder="Search customers..." value={customer} disabled={merging} onChange={value=>{automaticCustomer.current=false;setCustomer(String(value));onSelect([]);}}/>
        </div>
        <div className={`onhold-invoice-filter-row${route || customer || selectionQuery || from || to?' has-reset':''}`}><div className="onhold-invoice-search-field"><label>Search Bills</label>
        <SearchBar value={selectionQuery} onChange={event=>setSelectionQuery(event.target.value)} onClear={()=>setSelectionQuery('')} placeholder="Search bills..." ariaLabel="Search onhold bills"/>
        </div>
          <div className="onhold-invoice-date"><label>Date Range</label><DateRangePicker placeholder="Date Range" documentType="Onhold bills" from={from} to={to} onChange={(start,end)=>{onSelect([]);setFrom(start);setTo(end);}}/></div>
        {(route || customer || selectionQuery || from || to) && <button type="button" className="erp-button onhold-invoice-reset" title="Reset all filters to default" onClick={resetInvoiceFilters} disabled={merging}><X size={13}/>Reset</button>}
        </div>
        <div className="onhold-invoice-available-heading"><h2 className="onhold-invoice-panel-title">Reviewed Bills</h2><span className="onhold-invoice-available-summary">{availableBills.length} {availableBills.length===1?'Bill':'Bills'} · <strong>LKR {availableTotal.toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span></div>
        <div className="onhold-invoice-available" role="group" aria-label="Available Reviewed Bills" aria-busy={Boolean(loading)}>
          {loading?<p role="status">Refreshing onhold bill records…</p>:availableBills.map(b=><button key={b.id} type="button" className="onhold-invoice-bill-option" data-customer-name={b.customerName} data-customer-address={b.customerAddress || ''} aria-label={`Select ${b.heldNumber}`} aria-pressed={selected.includes(b.id)} disabled={!canSelectBill(b)} onClick={()=>selectBill(b,!selected.includes(b.id))}><span><strong>{b.heldNumber}</strong><small>{[b.customerName,b.customerAddress].filter(Boolean).join(' - ')}</small></span><span className="onhold-invoice-bill-amount"><span>LKR {Number(b.netTotal || 0).toFixed(2)}{selected.includes(b.id) && <Check size={13}/>}</span><small className="onhold-invoice-bill-date">{documentDate(b.createdAt || b.invoiceDate)}</small></span></button>)}
          {!loading && !availableBills.length && <p>No reviewed bills match these filters.</p>}
        </div>
      </aside>
      <section className="grn-items onhold-invoice-selected" aria-label="Selected Onhold Bills">
        <div className="onhold-invoice-selected-heading">
          <h2 className="onhold-invoice-panel-title">Selected Onhold Bills ({selected.length})</h2>
          <div className="onhold-sales-return-header-actions">
            {appliedReturns.length > 0 && (
              <div className="onhold-sales-return-badges">
                <span className="onhold-sales-return-pill onhold-sales-return-count" title={`${appliedReturns.length} returns applied`}>
                  {appliedReturns.length} {appliedReturns.length === 1 ? 'Return' : 'Returns'} ({returnProductCount} {returnProductCount === 1 ? 'Product' : 'Products'})
                </span>
                <span className="onhold-sales-return-pill onhold-sales-return-deduction" title="Sales return credit applied to invoice">
                  Deduction: <strong>LKR {returnAmount.toFixed(2)}</strong>
                </span>
                {pendingReturnCredit > 0 && (
                  <span className="onhold-sales-return-pill onhold-sales-return-cash" title="Excess sales return credit above invoice total; moves to Advance Balance after delivery">
                    Pending Return Credit: <strong>LKR {pendingReturnCredit.toFixed(2)}</strong>
                  </span>
                )}
                {discountValue > 0 && (
                  <span className="onhold-sales-return-pill onhold-sales-return-discount" title="Overall discount given">
                    Disc: <strong>{discountRate}% (LKR {discountValue.toFixed(2)})</strong>
                  </span>
                )}
                {cashAmount > 0 && (
                  <span className="onhold-sales-return-pill onhold-sales-return-cash" title="Cash discount given">
                    Cash Disc: <strong>{cashRate}% (LKR {cashAmount.toFixed(2)})</strong>
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              className="erp-button onhold-add-return-btn"
              title={appliedReturns.length > 0 ? "Edit selected sales returns" : "Add sales returns to this invoice"}
              disabled={loading || merging || returnBusy || !selectedCustomer}
              onClick={openReturns}
            >
              <Plus size={14}/>
              {returnBusy ? 'Loading…' : appliedReturns.length > 0 ? 'Edit Sales Return' : 'Sales Return'}
            </button>
          </div>
        </div>
        <div className="grn-table-scroll erp-table-frame erp-table-scroll onhold-selected-table" role="region" aria-label="Selected Bill Records" aria-busy={Boolean(loading)}><table className="erp-table"><thead><tr>{['Onhold Bill','Bill Date','Staff','Amount','Actions'].map(label=><th key={label} className={`erp-table-heading${label==='Amount'?' onhold-money':label==='Actions'?' erp-table-actions':''}`}>{label}</th>)}</tr></thead><tbody>
          {loading?<tr><td colSpan={5} className="erp-table-cell onhold-loading-cell"><span role="status">Refreshing onhold bill records…</span></td></tr>:selectedBills.map(b=><tr key={b.id} tabIndex={0} aria-label={`View Selected ${b.heldNumber}`} onClick={()=>onView(b)} onKeyDown={event=>{if(event.target===event.currentTarget && ['Enter',' '].includes(event.key)){event.preventDefault();onView(b);}}}><td className="erp-table-cell erp-table-code">{b.heldNumber}</td><td className="erp-table-cell erp-table-date">{documentDate(b.createdAt || b.invoiceDate)}</td><td className="erp-table-cell">{b.createdByName || b.createdBy || '—'}</td><td className="erp-table-cell onhold-money">LKR {Number(b.netTotal || 0).toFixed(2)}</td><td className="erp-table-cell erp-table-actions" onClick={event=>event.stopPropagation()}><div><button type="button" className="erp-table-icon-action" data-tone="danger" aria-label={`Remove ${b.heldNumber}`} title="Remove From Invoice" disabled={merging} onClick={()=>setPendingRemoval(b)}><Trash2 size={13}/></button></div></td></tr>)}
          {!loading && !selectedBills.length && <tr><td colSpan={5} className="erp-table-cell grn-empty">Select reviewed bills from the left to add them to this invoice.</td></tr>}
        </tbody></table></div>
        <div className="onhold-selected-packing" aria-label="Selected Bills Packing Counts">
          <span className="onhold-packing-label">Packing Count:</span>
          {packingFields.map(([key,label])=><span className="onhold-packing-item" key={key} data-empty={packingValue(selectedPacking,key)===0 || packingValue(selectedPacking,key)==='0'}><span>{label}</span>{' '}<strong>{packingValue(selectedPacking,key)}</strong></span>)}
        </div>

        {returnError && <p role="alert" className="onhold-discount-error">{returnError}</p>}

      </section>
    <footer className="onhold-editor-footer grn-form-actions onhold-invoice-footer">
      <div className="onhold-invoice-footer-actions">
        <div className="onhold-invoice-total"><span>Onhold Bill Total</span><strong>LKR {billsTotal.toFixed(2)}</strong></div>
        <label className="onhold-invoice-discount"><span>Overall Discount (%)</span><input className="input-glass erp-field" aria-label="Invoice discount percentage" type="text" inputMode="decimal" placeholder="0.00" value={invoiceDiscount} disabled={merging} onChange={event=>setInvoiceDiscount(Number(event.target.value)>20?'20':event.target.value)} aria-invalid={!discountValid} aria-describedby={!discountValid?'onhold-discount-error':undefined}/></label>
        <label className="onhold-invoice-discount"><span>Cash Discount (%)</span><input className="input-glass erp-field" aria-label="Invoice cash discount percentage" type="text" inputMode="decimal" placeholder="0.00" value={cashDiscount} disabled={merging} onChange={event=>setCashDiscount(Number(event.target.value)>5?'5':event.target.value)} aria-invalid={!cashValid} aria-describedby={!cashValid?'onhold-cash-discount-error':undefined}/></label>
        {returnAmount > 0 && (
          <div className="onhold-invoice-total onhold-invoice-return-deduction">
            <span>Sales Return</span>
            <strong style={{ color: '#e11d48' }}>-LKR {returnAmount.toFixed(2)}</strong>
          </div>
        )}
        <div className="onhold-invoice-total onhold-invoice-net-total">
          <span>{returnAmount > 0 ? 'Amount Due' : 'Net Invoice Total'}</span>
          <strong>LKR {(returnAmount > 0 ? returnBalance : invoiceTotal).toFixed(2)}</strong>
        </div>
        {pendingReturnCredit > 0 && (
          <div className="onhold-invoice-total" title="Excess sales return credit above invoice total; moves to Advance Balance after delivery">
            <span>Pending Return Credit</span>
            <strong style={{ color: '#0284c7' }}>LKR {pendingReturnCredit.toFixed(2)}</strong>
          </div>
        )}
        <div className="onhold-invoice-submit-actions">
        <button type="button" className="erp-button erp-button-primary" disabled={loading || merging || !canMerge || !discountValid || !cashValid} onClick={()=>onMerge({discountPercent:discountRate,cashDiscountPercent:cashRate,...(returnIds.length?{selectedReturnCreditIds:returnIds}:{})})}><Layers size={15}/>{merging?'Creating…':'Create Invoice'}</button></div>
      </div>
      {!discountValid && <p className="onhold-discount-error" id="onhold-discount-error" role="alert">Enter an overall discount from 0% to 20%, with at most two decimal places.</p>}
      {!cashValid && <p className="onhold-discount-error" id="onhold-cash-discount-error" role="alert">Cash discount must be between 0% and 5%, with at most two decimal places.</p>}
    </footer>
    </div></div>
    {returnPicker!=null && createPortal(<div className="modal-backdrop purchasing-no-shadows onhold-return-backdrop"><section className="glass-modal onhold-return-dialog" role="dialog" aria-modal="true" aria-labelledby="onhold-return-title" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();if(!merging)setReturnPicker(null);}if(event.key==='Tab'){const controls=[...event.currentTarget.querySelectorAll('button:not(:disabled),input:not(:disabled)')];const first=controls[0],last=controls.at(-1);if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}}}}>
      <header className="purchase-inspection-header"><div className="purchase-inspection-title"><h2 className="erp-dialog-title" id="onhold-return-title">Add Sales Returns</h2><p>{selectedBills[0]?.customerName} · Select available returns to deduct from this invoice.</p></div><button type="button" className="purchase-inspection-close" aria-label="Close sales returns" disabled={merging} onClick={()=>setReturnPicker(null)}><X size={18}/></button></header>
      <div className="erp-table-frame erp-table-scroll onhold-return-table-frame">
        <table className="erp-table onhold-return-table">
          <thead>
            <tr>
              <th className="erp-table-heading" style={{width:'40px',textAlign:'center'}}>Select</th>
              <th className="erp-table-heading">Return #</th>
              <th className="erp-table-heading">Date</th>
              <th className="erp-table-heading">Products</th>
              <th className="erp-table-heading onhold-money">Total Amount</th>
              <th className="erp-table-heading onhold-money">Discount</th>
              <th className="erp-table-heading onhold-money">Available Credit</th>
              <th className="erp-table-heading" style={{textAlign:'center'}}>Condition</th>
              <th className="erp-table-heading" style={{textAlign:'center'}}>Status</th>
              <th className="erp-table-heading erp-table-actions" style={{textAlign:'center'}}>Action</th>
            </tr>
          </thead>
          <tbody>
            {returnOptions.map(credit => {
              const creditIdStr = String(credit.id);
              const isSelected = returnIds.includes(creditIdStr);
              const isUnavailable = credit.id == null || Boolean(credit.unavailableReason) || Number(credit.available || 0) <= 0;
              const returnNo = credit.returnNumber || credit.number;
              const creditNo = credit.number || credit.returnNumber;
              const totalVal = Number(credit.totalAmount != null ? credit.totalAmount : credit.amount || 0);
              const discountVal = Number(credit.discount || credit.discountAmount || 0);
              const availVal = Number(credit.available || 0);
              const prodText = credit.productCount != null ? `${credit.productCount} ${credit.productCount === 1 ? 'Product' : 'Products'}` : credit.productSummary || '—';
              const conditionText = credit.condition ? credit.condition.replace(/_/g, ' ') : 'GOOD RETURN';
              return (
                <tr key={credit.returnId || credit.id} data-unavailable={Boolean(credit.unavailableReason)}>
                  <td className="erp-table-cell" style={{textAlign:'center'}}>
                    <input
                      type="checkbox"
                      aria-label={`Use return credit ${creditNo}`}
                      disabled={merging || isUnavailable}
                      checked={isSelected}
                      onChange={() => setReturnIds(ids => ids.includes(creditIdStr) ? ids.filter(id => id !== creditIdStr) : [...ids, creditIdStr])}
                    />
                  </td>
                  <td className="erp-table-cell erp-table-code">
                    <strong>{returnNo}</strong>
                    {credit.number && credit.returnNumber && credit.number !== credit.returnNumber && (
                      <small style={{display:'block',color:'#64748b'}}>{credit.number}</small>
                    )}
                  </td>
                  <td className="erp-table-cell erp-table-date">
                    {documentDate(credit.returnDate || credit.createdAt || new Date())}
                  </td>
                  <td className="erp-table-cell" title={credit.productSummary || undefined}>
                    {prodText}
                  </td>
                  <td className="erp-table-cell onhold-money">
                    LKR {totalVal.toFixed(2)}
                  </td>
                  <td className="erp-table-cell onhold-money">
                    LKR {discountVal.toFixed(2)}
                  </td>
                  <td className="erp-table-cell onhold-money" style={{fontWeight:600,color:availVal>0?'#16a34a':'#94a3b8'}}>
                    LKR {availVal.toFixed(2)}
                  </td>
                  <td className="erp-table-cell" style={{textAlign:'center'}}>
                    <span className={`erp-badge ${credit.condition === 'DAMAGED' ? 'badge-warning' : credit.condition === 'REJECTED' ? 'badge-danger' : 'badge-success'}`}>
                      {conditionText}
                    </span>
                  </td>
                  <td className="erp-table-cell" style={{textAlign:'center'}}>
                    {credit.unavailableReason ? (
                      <span className="erp-badge badge-neutral" title={credit.unavailableReason} style={{fontSize:'11px',whiteSpace:'normal',color:'#64748b'}}>
                        {credit.unavailableReason}
                      </span>
                    ) : (
                      <StatusBadge status={credit.status || 'CREDIT_AVAILABLE'} label={credit.status === 'APPROVED' ? 'APPROVED' : 'CREDIT AVAILABLE'} />
                    )}
                  </td>
                  <td className="erp-table-cell erp-table-actions" style={{textAlign:'center'}}>
                    {isUnavailable ? (
                      <span style={{fontSize:'12px',color:'#94a3b8'}}>Unavailable</span>
                    ) : isSelected ? (
                      <button
                        type="button"
                        className="erp-button onhold-return-action-remove"
                        aria-label={`Remove ${returnNo} from invoice`}
                        title="Remove from invoice"
                        disabled={merging}
                        onClick={() => setReturnIds(ids => ids.filter(id => id !== creditIdStr))}
                      >
                        <Trash2 size={12}/> Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="erp-button erp-button-primary onhold-return-action-add"
                        aria-label={`Add ${returnNo} to invoice`}
                        title="Add to invoice"
                        disabled={merging}
                        onClick={() => setReturnIds(ids => [...ids, creditIdStr])}
                      >
                        <Plus size={12}/> Add to Invoice
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {!returnOptions.length && (
              <tr>
                <td colSpan={10} className="erp-table-cell grn-empty" style={{textAlign:'center',padding:'24px'}}>
                  No available sales return credit for this customer.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="onhold-return-due">Amount Due <strong>LKR {returnBalance.toFixed(2)}</strong>{pendingReturnCredit > 0 && <> · Pending Return Credit (On Delivery) <strong>LKR {pendingReturnCredit.toFixed(2)}</strong></>}</div>
      <footer><span>{appliedReturns.length} selected · LKR {returnAmount.toFixed(2)}</span><div style={{display:'flex',gap:'8px',marginLeft:'auto'}}>{returnIds.length > 0 && <button type="button" className="erp-button erp-button-secondary" onClick={()=>setReturnIds([])}>Clear</button>}<button type="button" autoFocus className="erp-button erp-button-primary" onClick={()=>setReturnPicker(null)}>Apply & Close</button></div></footer>
    </section></div>,document.body)}
    {pendingRemoval && <RemovalDialog item={{name:pendingRemoval.heldNumber,sku:pendingRemoval.customerName}} title="Remove onhold bill?" description="Remove this bill from the invoice selection? The saved onhold bill will remain available." confirmLabel="Remove Bill" busy={merging} onClose={()=>setPendingRemoval(null)} onConfirm={()=>{selectBill(pendingRemoval,false);setPendingRemoval(null);}}/>}
  </div>;

}
