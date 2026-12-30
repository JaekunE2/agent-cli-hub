impl Cron{
    fn local(&self,ms:i64)->Result<jiff::civil::Date>{
        let instant=Timestamp::from_millisecond(ms).map_err(|_|"Time out of range")?;
        Ok(self.zone.to_datetime(instant).date())
    }
    pub fn find(&self,lo:i64,hi:i64,back:bool)->Result<Option<i64>>{
        let first=self.local(lo)?;
        let last=self.local(hi)?;
        let mut d=if back{last}else{first};
        while d>=first&&d<=last{
            let dom=self.day&(1<<d.day())!=0;
            let dow=self.week&(1<<d.weekday().to_sunday_zero_offset())!=0;
            if self.month&(1<<d.month())!=0&&(if self.either{dom||dow}else{dom&&dow}){
                for i in 0..24{
                    let h=if back{23-i}else{i};
                    if self.h&(1<<h)==0{continue}
                    for j in 0..60{
                        let m=if back{59-j}else{j};
                        if self.m&(1<<m)==0{continue}
                        let wall=d.at(h,m,0,0);
                        let instant=self.zone.to_ambiguous_timestamp(wall).earlier().map_err(|_|"Time out of range")?;
                        let ms=instant.as_millisecond();
                        // The earlier occurrence of a fold is unique. A gap cannot round-trip.
                        if ms>=lo&&ms<=hi&&self.zone.to_datetime(instant)==wall{return Ok(Some(ms))}
                    }
                }
            }
            if d==if back{first}else{last}{break}
            d=if back{d.yesterday()}else{d.tomorrow()}.map_err(|_|"Time out of range")?;
        }
        Ok(None)
    }
}
