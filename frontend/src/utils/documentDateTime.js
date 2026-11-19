// Backend LocalDateTime values are Sri Lanka local time, not browser local time.
export function documentDateTime(value){
 if(!value)return '—';
 const raw=String(value);if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
 const date=new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)?raw:raw+'+05:30');
 if(Number.isNaN(date.getTime()))return '—';
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
 const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',hour:'2-digit',minute:'2-digit',hour12:true}).format(date).toUpperCase();
 return `${day} · ${time}`;
}

export const documentDate=value=>documentDateTime(value).split(' · ')[0];
