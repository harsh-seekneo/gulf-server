import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import Dealer from "../dealer/dealer.model.js";


export const getDealerDashboardSummary = async (userId) => {


  // Find dealer from logged-in user
  const dealer = await Dealer.findOne({
    user: userId,
  });



  // Active Listings
  const activeListings =
    await VehicleListing.countDocuments({
      owner: userId,
      status: "PUBLISHED",
      isActive: true,
      isDeleted: false,
    });



  // Total Views
  const viewResult =
    await VehicleListing.aggregate([

      {
        $match:{
          owner:userId,
          isDeleted:false,
        },
      },

      {
        $group:{
          _id:null,

          totalViews:{
            $sum:"$viewCount",
          },
        },
      },

    ]);



  const totalViews =
    viewResult.length
      ? viewResult[0].totalViews
      : 0;



  // Leads (connect later with leads module)
  const leadsReceived = 0;




  // Weekly Views

  const weeklyViews = [];

  for(let i=6;i>=0;i--){

    const date = new Date();

    date.setDate(
      date.getDate()-i
    );


    weeklyViews.push({

      day:
        date.toLocaleDateString(
          "en-US",
          {
            weekday:"short",
          }
        ),


      views:0,

    });

  }





  // Top Performing Vehicles

  const topVehicles =
    await VehicleListing.find({

      owner:userId,

      status:"PUBLISHED",

      isDeleted:false,

    })

    .sort({
      viewCount:-1,
    })

    .limit(5)

    .select(
      `
      vehicleInfo.title
      pricing.price
      viewCount
      media.featuredImage
      `
    )

    .lean();





  // Dealer Subscription Days

  let daysRemaining = null;

  let daysLabel = "N/A";



  if(dealer){


    const dealerSubscription =
      await DealerSubscription.findOne({

        dealer:dealer._id,

        status:"ACTIVE",

      });



    if(
      dealerSubscription?.endDate
    ){

      const today = new Date();

      const expiry =
        new Date(
          dealerSubscription.endDate
        );


      today.setHours(
        0,0,0,0
      );


      expiry.setHours(
        0,0,0,0
      );



      const diff =
        Math.ceil(
          (
            expiry - today
          )
          /
          (
            1000 *
            60 *
            60 *
            24
          )
        );



      daysRemaining =
        Math.max(
          diff,
          0
        );



      daysLabel =
        diff > 0
          ? `${diff} days remaining`
          : "Expired";

    }

  }





  return {


    stats:{

      activeListings,

      totalViews,

      leadsReceived,

    },



    subscription:{

      daysRemaining,

      daysLabel,

    },



    weeklyViews,



    topVehicles,


  };


};